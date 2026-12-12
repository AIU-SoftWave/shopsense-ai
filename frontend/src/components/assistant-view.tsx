"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { chatWithAssistant, getHealth, toErrorMessage } from "@/lib/api";
import {
  ARTIFACT_META,
  SUGGESTED_QUESTIONS,
  buildHistoryPayload,
  parseAnswerBlocks,
  parseInlineTokens,
  type AnswerBlock,
  type ChatTurn,
} from "@/lib/assistant";
import { cn } from "@/lib/cn";
import { useApi } from "@/lib/use-api";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardBody, CardHeader } from "./ui/card";
import { PageHeader } from "./ui/page-header";
import { InlineAlert } from "./ui/states";

const MAX_MESSAGE_LENGTH = 2000;

function renderInlineTokens(text: string) {
  return parseInlineTokens(text).map((tok) => {
    if (tok.kind === "code") {
      return (
        <code
          key={tok.id}
          className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-xs text-slate-800"
        >
          {tok.text}
        </code>
      );
    }
    if (tok.kind === "bold") {
      return (
        <strong key={tok.id} className="font-semibold text-slate-900">
          {tok.text}
        </strong>
      );
    }
    if (tok.kind === "italic") {
      return (
        <em key={tok.id} className="italic text-slate-800">
          {tok.text}
        </em>
      );
    }
    return <span key={tok.id}>{tok.text}</span>;
  });
}

function renderAnswerBlock(block: AnswerBlock) {
  if (block.kind === "heading") {
    return (
      <h4 key={block.id} className="pt-1.5 text-sm font-semibold text-slate-900">
        {renderInlineTokens(block.text)}
      </h4>
    );
  }
  if (block.kind === "divider") {
    return <hr key={block.id} className="my-2 border-slate-200" />;
  }
  if (block.kind === "list") {
    return (
      <ul key={block.id} className="list-disc space-y-1.5 pl-5">
        {block.items.map((item) => (
          <li
            key={item.id}
            className={item.nested ? "ml-4 list-[circle]" : undefined}
          >
            {renderInlineTokens(item.text)}
          </li>
        ))}
      </ul>
    );
  }
  if (block.kind === "ordered-list") {
    return (
      <ol key={block.id} className="list-decimal space-y-1.5 pl-5">
        {block.items.map((item) => (
          <li key={item.id}>{renderInlineTokens(item.text)}</li>
        ))}
      </ol>
    );
  }
  return <p key={block.id}>{renderInlineTokens(block.text)}</p>;
}

function FormattedAnswer({ text }: { readonly text: string }) {
  const blocks = parseAnswerBlocks(text);
  return (
    <div className="space-y-2.5 text-sm leading-6 text-slate-700">
      {blocks.map((block) => renderAnswerBlock(block))}
    </div>
  );
}

function formatFallbackReason(reason: string): string {
  if (reason === "unverified_model_output") {
    return "Fallback: unverified model output";
  }
  return "Fallback: Gemini unavailable";
}

function MessageBubble({ turn }: { readonly turn: ChatTurn }) {
  const isUser = turn.role === "user";
  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-indigo-600 px-4 py-3 text-sm leading-6 text-white shadow-sm">
          {turn.content}
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="w-full max-w-[95%] rounded-2xl rounded-bl-sm border border-slate-200 bg-slate-50/70 px-4 py-3.5">
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <Badge tone={turn.mode === "gemini" ? "brand" : "neutral"}>
            {turn.mode === "gemini"
              ? `Gemini (${turn.model ?? "3.5-flash-lite"})`
              : "Artifact fallback"}
          </Badge>
          {turn.grounded === false && turn.fallbackReason !== "unverified_model_output" ? (
            <Badge tone="warning">Out of dataset scope</Badge>
          ) : null}
          {turn.fallbackReason ? (
            <Badge tone="warning">{formatFallbackReason(turn.fallbackReason)}</Badge>
          ) : null}
          {(turn.sources ?? []).map((src) => {
            const meta = ARTIFACT_META[src];
            return (
              <Badge key={src} tone={meta.tone}>
                {meta.label}
              </Badge>
            );
          })}
        </div>

        <FormattedAnswer text={turn.content} />

        {turn.evidence && turn.evidence.length > 0 ? (
          <details className="mt-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
            <summary className="cursor-pointer font-medium text-slate-700 hover:text-indigo-700">
              Inspect grounded evidence ({turn.evidence.length}{" "}
              {turn.evidence.length === 1 ? "tool call" : "tool calls"})
            </summary>
            <ul className="mt-2 space-y-1.5 border-t border-slate-100 pt-2">
              {turn.evidence.map((item) => (
                <li key={`${item.artifact}-${item.tool}-${item.summary}`} className="leading-5">
                  <span className="font-mono font-semibold text-slate-800">{item.tool}</span>
                  <span className="text-slate-400"> · {item.artifact} — </span>
                  <span>{item.summary}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>
    </div>
  );
}

function SuggestedQuestionsPanel({
  disabled,
  onSelect,
}: {
  readonly disabled: boolean;
  readonly onSelect: (prompt: string) => void;
}) {
  return (
    <Card>
      <CardHeader
        title="Suggested questions"
        description="Click any prompt to verify grounded numbers against the project artifacts."
      />
      <CardBody className="space-y-2">
        {SUGGESTED_QUESTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            disabled={disabled}
            onClick={() => onSelect(item.prompt)}
            className={cn(
              "w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-left transition-colors",
              "hover:border-indigo-300 hover:bg-indigo-50/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600",
              "disabled:cursor-not-allowed disabled:opacity-60",
            )}
          >
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-indigo-600">
              {item.category}
            </span>
            <span className="mt-0.5 block text-sm font-medium text-slate-900">
              {item.label}
            </span>
          </button>
        ))}
      </CardBody>
    </Card>
  );
}

function GroundingInfoPanel() {
  return (
    <Card>
      <CardHeader
        title="How grounding works"
        description="Anti-hallucination design for Bonus Task 1."
      />
      <CardBody className="space-y-3 text-xs leading-5 text-slate-600">
        <p>
          Every answer is computed from Python query tools backed by the exported project
          artifacts — never guessed from LLM memory.
        </p>
        <ul className="list-disc space-y-1 pl-4">
          <li>
            <span className="font-mono text-slate-800">eda_summary.json</span> — dataset KPIs,
            monthly conversion, visitor types, traffic &amp; regions.
          </li>
          <li>
            <span className="font-mono text-slate-800">metrics.json</span> — LightGBM vs Logistic
            Regression metrics, CV grid, SHAP &amp; PageValues ablation.
          </li>
          <li>
            <span className="font-mono text-slate-800">cluster_profiles.json</span> — K-Means{" "}
            <span className="font-mono">k=3</span> personas &amp; retrospective caveat.
          </li>
        </ul>
        <div className="flex flex-wrap gap-3 border-t border-slate-100 pt-2.5 text-xs font-medium">
          <Link href="/" className="text-indigo-600 hover:text-indigo-500">
            Overview →
          </Link>
          <Link href="/segments" className="text-indigo-600 hover:text-indigo-500">
            Segments →
          </Link>
          <Link href="/predict" className="text-indigo-600 hover:text-indigo-500">
            Predictor →
          </Link>
        </div>
      </CardBody>
    </Card>
  );
}

export function AssistantView() {
  const { data: health } = useApi(getHealth);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const nextIdRef = useRef(1);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [turns.length, submitting]);

  const latestAssistant = [...turns].reverse().find((t) => t.role === "assistant");
  const activeMode = latestAssistant?.mode ?? health?.assistant_mode ?? "fallback";

  async function submitPrompt(rawPrompt: string) {
    const prompt = rawPrompt.trim();
    if (!prompt || submitting) {
      return;
    }

    setErrorMsg(null);
    const history = buildHistoryPayload(turns);
    const userTurn: ChatTurn = {
      id: `turn-${nextIdRef.current++}`,
      role: "user",
      content: prompt,
    };

    setTurns((prev) => [...prev, userTurn]);
    setInput("");
    setSubmitting(true);

    try {
      const res = await chatWithAssistant({ message: prompt, history });
      const assistantTurn: ChatTurn = {
        id: `turn-${nextIdRef.current++}`,
        role: "assistant",
        content: res.answer,
        mode: res.mode,
        model: res.model,
        sources: res.sources,
        toolsUsed: res.tools_used,
        evidence: res.evidence,
        grounded: res.grounded,
        fallbackReason: res.fallback_reason,
      };
      setTurns((prev) => [...prev, assistantTurn]);
    } catch (err) {
      setErrorMsg(toErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void submitPrompt(input);
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void submitPrompt(input);
    }
  }

  function handleClear() {
    setTurns([]);
    setErrorMsg(null);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Bonus task 1"
        title="Smart Data Mining Assistant"
        description="Ask natural-language questions about the UCI dataset, LightGBM vs baseline metrics, K-Means personas, or SHAP drivers — grounded strictly in exported artifacts."
        actions={
          <>
            <Badge tone={activeMode === "gemini" ? "brand" : "neutral"}>
              {activeMode === "gemini"
                ? "Gemini + artifact tools"
                : "Artifact fallback mode"}
            </Badge>
            {turns.length > 0 ? (
              <Button variant="secondary" size="sm" onClick={handleClear} disabled={submitting}>
                Clear chat
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <Card className="flex flex-col">
            <CardHeader
              title="Conversation"
              description="Every answer shows the exact artifact files and tool evidence used."
            />
            <CardBody className="flex flex-col gap-4">
              <div
                role="log"
                aria-live="polite"
                aria-label="Assistant messages"
                className="min-h-[340px] max-h-[540px] space-y-4 overflow-y-auto pr-1"
              >
                {turns.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-5 text-sm text-slate-600">
                    <p className="font-medium text-slate-900">
                      Ask a question or pick a suggested prompt on the right.
                    </p>
                    <p className="mt-1.5 leading-6">
                      The assistant calls Python tools over{" "}
                      <span className="font-mono text-xs text-slate-800">eda_summary.json</span>,{" "}
                      <span className="font-mono text-xs text-slate-800">metrics.json</span>, and{" "}
                      <span className="font-mono text-xs text-slate-800">
                        cluster_profiles.json
                      </span>{" "}
                      so statistics match the notebooks and dashboard.
                    </p>
                  </div>
                ) : (
                  turns.map((turn) => <MessageBubble key={turn.id} turn={turn} />)
                )}

                {submitting ? (
                  <div className="flex justify-start">
                    <div className="rounded-2xl rounded-bl-sm border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
                      Querying project artifacts…
                    </div>
                  </div>
                ) : null}
                <div ref={endRef} />
              </div>

              {errorMsg ? (
                <InlineAlert tone="danger" title="Assistant request failed">
                  {errorMsg}
                </InlineAlert>
              ) : null}

              <form onSubmit={handleSubmit} className="space-y-2.5 border-t border-slate-100 pt-4">
                <label htmlFor="assistant-question" className="sr-only">
                  Ask a data mining question
                </label>
                <textarea
                  id="assistant-question"
                  rows={3}
                  maxLength={MAX_MESSAGE_LENGTH}
                  value={input}
                  disabled={submitting}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask about monthly conversion, LightGBM vs Logistic Regression, K-Means personas, or SHAP features..."
                  className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:bg-slate-50 disabled:text-slate-400"
                />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">
                    Press Enter to send · Shift+Enter for new line ({input.length}/
                    {MAX_MESSAGE_LENGTH})
                  </span>
                  <Button type="submit" disabled={submitting || !input.trim()}>
                    {submitting ? "Thinking…" : "Ask assistant"}
                  </Button>
                </div>
              </form>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-4">
          <SuggestedQuestionsPanel
            disabled={submitting}
            onSelect={(prompt) => {
              void submitPrompt(prompt);
            }}
          />
          <GroundingInfoPanel />
        </div>
      </div>
    </div>
  );
}
