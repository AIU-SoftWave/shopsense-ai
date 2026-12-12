import type { BadgeTone } from "@/components/ui/badge";
import type { ArtifactSource, ChatEvidence, ChatMessagePayload, ChatRole } from "./types";

export interface SuggestedQuestion {
  id: string;
  category: string;
  label: string;
  prompt: string;
}

export interface ChatTurn {
  id: string;
  role: ChatRole;
  content: string;
  mode?: "gemini" | "fallback";
  model?: string | null;
  sources?: ArtifactSource[];
  toolsUsed?: string[];
  evidence?: ChatEvidence[];
  grounded?: boolean;
  fallbackReason?: string | null;
}

export interface ListItem {
  text: string;
  nested: boolean;
}

export type AnswerBlock =
  | { kind: "heading"; level: number; text: string }
  | { kind: "divider" }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: ListItem[] }
  | { kind: "ordered-list"; items: string[] };

export type InlineToken =
  | { kind: "text"; text: string }
  | { kind: "bold"; text: string }
  | { kind: "italic"; text: string }
  | { kind: "code"; text: string };

export const SUGGESTED_QUESTIONS: readonly SuggestedQuestion[] = [
  {
    id: "monthly-conversion",
    category: "EDA · Seasonality",
    label: "Highest converting month vs overall average",
    prompt: "Which month has the highest conversion rate and how does it compare to the overall average?",
  },
  {
    id: "model-comparison",
    category: "Modeling · Metrics",
    label: "LightGBM winner vs Logistic Regression baseline",
    prompt: "How did our best model perform compared to the Logistic Regression baseline on PR-AUC and F1?",
  },
  {
    id: "kmeans-segments",
    category: "Clustering · Personas",
    label: "Highest-converting K-Means visitor segment",
    prompt: "Which K-Means visitor segment converts the most, and what defines their browsing behavior?",
  },
  {
    id: "shap-ablation",
    category: "Explainability · SHAP",
    label: "Top SHAP drivers & PageValues ablation impact",
    prompt: "What are the top SHAP features driving predictions, and what happens without PageValues?",
  },
  {
    id: "visitor-types",
    category: "EDA · Visitors",
    label: "New vs Returning visitor conversion rates",
    prompt: "Do New_Visitor or Returning_Visitor sessions convert at a higher rate?",
  },
  {
    id: "out-of-scope-guardrail",
    category: "Guardrail · Scope Check",
    label: "Out-of-scope check: average order value in USD",
    prompt: "What is the average order value in USD?",
  },
];

export const ARTIFACT_META: Record<ArtifactSource, { label: string; tone: BadgeTone }> = {
  "eda_summary.json": { label: "eda_summary.json", tone: "info" },
  "metrics.json": { label: "metrics.json", tone: "brand" },
  "cluster_profiles.json": { label: "cluster_profiles.json", tone: "success" },
};

export function buildHistoryPayload(
  turns: readonly ChatTurn[],
  maxTurns: number = 10,
): ChatMessagePayload[] {
  return turns
    .filter((t) => t.content.trim().length > 0)
    .slice(-maxTurns)
    .map((t) => ({ role: t.role, content: t.content.trim() }));
}

const HR_RE = /^(?:-{3,}|\*{3,}|_{3,})$/;
const HEADING_RE = /^(#{1,6})\s+(.+)$/;
const BULLET_RE = /^(\s*)[-*•]\s+(.+)$/;
const ORDERED_RE = /^\s*\d+[.)]\s+(.+)$/;
const INLINE_RE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;

export function parseAnswerBlocks(raw: string): AnswerBlock[] {
  const lines = raw.split(/\r?\n/);
  const blocks: AnswerBlock[] = [];
  let listItems: ListItem[] = [];
  let orderedItems: string[] = [];

  const flushLists = () => {
    if (listItems.length > 0) {
      blocks.push({ kind: "list", items: listItems });
      listItems = [];
    }
    if (orderedItems.length > 0) {
      blocks.push({ kind: "ordered-list", items: orderedItems });
      orderedItems = [];
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushLists();
      continue;
    }

    if (HR_RE.test(trimmed)) {
      flushLists();
      blocks.push({ kind: "divider" });
      continue;
    }

    const headingMatch = HEADING_RE.exec(trimmed);
    if (headingMatch) {
      flushLists();
      blocks.push({ kind: "heading", level: headingMatch[1].length, text: headingMatch[2].trim() });
      continue;
    }

    const bulletMatch = BULLET_RE.exec(line);
    if (bulletMatch) {
      if (orderedItems.length > 0) {
        flushLists();
      }
      listItems.push({ text: bulletMatch[2].trim(), nested: bulletMatch[1].length >= 2 });
      continue;
    }

    const orderedMatch = ORDERED_RE.exec(line);
    if (orderedMatch) {
      if (listItems.length > 0) {
        flushLists();
      }
      orderedItems.push(orderedMatch[1].trim());
      continue;
    }

    flushLists();
    blocks.push({ kind: "paragraph", text: trimmed });
  }
  flushLists();
  return blocks;
}

export function parseInlineTokens(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(INLINE_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      tokens.push({ kind: "text", text: text.slice(lastIndex, idx) });
    }
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      tokens.push({ kind: "code", text: token.slice(1, -1) });
    } else if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      tokens.push({ kind: "bold", text: token.slice(2, -2) });
    } else if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      tokens.push({ kind: "italic", text: token.slice(1, -1) });
    } else {
      tokens.push({ kind: "text", text: token });
    }
    lastIndex = idx + token.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ kind: "text", text: text.slice(lastIndex) });
  }
  return tokens;
}
