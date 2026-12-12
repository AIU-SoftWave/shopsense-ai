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

export type AnswerBlock =
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: string[] };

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

export function parseAnswerBlocks(raw: string): AnswerBlock[] {
  const lines = raw.split(/\r?\n/);
  const blocks: AnswerBlock[] = [];
  let listItems: string[] = [];

  const flushList = () => {
    if (listItems.length > 0) {
      blocks.push({ kind: "list", items: listItems });
      listItems = [];
    }
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      flushList();
      continue;
    }
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      listItems.push(trimmed.slice(2).trim());
    } else {
      flushList();
      blocks.push({ kind: "paragraph", text: trimmed });
    }
  }
  flushList();
  return blocks;
}
