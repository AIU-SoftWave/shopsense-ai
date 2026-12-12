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
  id: string;
  text: string;
  nested: boolean;
}

export type AnswerBlock =
  | { id: string; kind: "heading"; level: number; text: string }
  | { id: string; kind: "divider" }
  | { id: string; kind: "paragraph"; text: string }
  | { id: string; kind: "list"; items: ListItem[] }
  | { id: string; kind: "ordered-list"; items: ListItem[] };

export type InlineToken =
  | { id: string; kind: "text"; text: string }
  | { id: string; kind: "bold"; text: string }
  | { id: string; kind: "italic"; text: string }
  | { id: string; kind: "code"; text: string };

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

const INLINE_RE = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;

function isDividerLine(trimmed: string): boolean {
  if (trimmed.length < 3) {
    return false;
  }
  const ch = trimmed[0];
  if (ch !== "-" && ch !== "*" && ch !== "_") {
    return false;
  }
  return [...trimmed].every((c) => c === ch);
}

function parseHeadingLine(trimmed: string): { level: number; text: string } | null {
  let hashes = 0;
  while (hashes < trimmed.length && trimmed[hashes] === "#") {
    hashes++;
  }
  if (hashes === 0 || hashes > 6 || trimmed[hashes] !== " ") {
    return null;
  }
  const text = trimmed.slice(hashes + 1).trim();
  return text ? { level: hashes, text } : null;
}

function parseBulletLine(line: string): { text: string; nested: boolean } | null {
  const indent = line.length - line.trimStart().length;
  const trimmed = line.slice(indent);
  const marker = trimmed[0];
  if ((marker !== "-" && marker !== "*" && marker !== "•") || trimmed[1] !== " ") {
    return null;
  }
  const text = trimmed.slice(2).trim();
  return text ? { text, nested: indent >= 2 } : null;
}

function parseOrderedLine(trimmed: string): string | null {
  let i = 0;
  while (i < trimmed.length && trimmed[i] >= "0" && trimmed[i] <= "9") {
    i++;
  }
  if (i === 0 || (trimmed[i] !== "." && trimmed[i] !== ")") || trimmed[i + 1] !== " ") {
    return null;
  }
  const text = trimmed.slice(i + 2).trim();
  return text || null;
}

class BlockAccumulator {
  readonly blocks: AnswerBlock[] = [];
  private bullets: ListItem[] = [];
  private ordered: ListItem[] = [];

  flush(): void {
    if (this.bullets.length > 0) {
      this.blocks.push({ id: `blk-${this.blocks.length}-list`, kind: "list", items: this.bullets });
      this.bullets = [];
    }
    if (this.ordered.length > 0) {
      this.blocks.push({
        id: `blk-${this.blocks.length}-ordered`,
        kind: "ordered-list",
        items: this.ordered,
      });
      this.ordered = [];
    }
  }

  addBullet(text: string, nested: boolean): void {
    if (this.ordered.length > 0) {
      this.flush();
    }
    this.bullets.push({ id: `li-${this.blocks.length}-${this.bullets.length}`, text, nested });
  }

  addOrdered(text: string): void {
    if (this.bullets.length > 0) {
      this.flush();
    }
    this.ordered.push({
      id: `oli-${this.blocks.length}-${this.ordered.length}`,
      text,
      nested: false,
    });
  }

  addBlock(block: AnswerBlock): void {
    this.flush();
    this.blocks.push(block);
  }
}

export function parseAnswerBlocks(raw: string): AnswerBlock[] {
  const acc = new BlockAccumulator();

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      acc.flush();
      continue;
    }
    if (isDividerLine(trimmed)) {
      acc.addBlock({ id: `blk-${acc.blocks.length}-divider`, kind: "divider" });
      continue;
    }
    const heading = parseHeadingLine(trimmed);
    if (heading) {
      acc.addBlock({ id: `blk-${acc.blocks.length}-heading`, kind: "heading", ...heading });
      continue;
    }
    const bullet = parseBulletLine(line);
    if (bullet) {
      acc.addBullet(bullet.text, bullet.nested);
      continue;
    }
    const ordered = parseOrderedLine(trimmed);
    if (ordered) {
      acc.addOrdered(ordered);
      continue;
    }
    acc.addBlock({ id: `blk-${acc.blocks.length}-p`, kind: "paragraph", text: trimmed });
  }

  acc.flush();
  return acc.blocks;
}

export function parseInlineTokens(text: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(INLINE_RE)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      tokens.push({ id: `tok-${tokens.length}-text`, kind: "text", text: text.slice(lastIndex, idx) });
    }
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`") && token.length > 2) {
      tokens.push({ id: `tok-${tokens.length}-code`, kind: "code", text: token.slice(1, -1) });
    } else if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      tokens.push({ id: `tok-${tokens.length}-bold`, kind: "bold", text: token.slice(2, -2) });
    } else if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      tokens.push({ id: `tok-${tokens.length}-italic`, kind: "italic", text: token.slice(1, -1) });
    } else {
      tokens.push({ id: `tok-${tokens.length}-text`, kind: "text", text: token });
    }
    lastIndex = idx + token.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ id: `tok-${tokens.length}-text`, kind: "text", text: text.slice(lastIndex) });
  }
  return tokens;
}
