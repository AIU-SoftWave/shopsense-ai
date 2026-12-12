import { describe, expect, it } from "vitest";

import {
  SUGGESTED_QUESTIONS,
  buildHistoryPayload,
  parseAnswerBlocks,
  parseInlineTokens,
  type ChatTurn,
} from "./assistant";

describe("SUGGESTED_QUESTIONS", () => {
  it("includes at least three core analytical questions plus guardrail demo", () => {
    expect(SUGGESTED_QUESTIONS.length).toBeGreaterThanOrEqual(4);
    const prompts = SUGGESTED_QUESTIONS.map((q) => q.prompt.toLowerCase());
    expect(prompts.some((p) => p.includes("month") && p.includes("conversion"))).toBe(true);
    expect(prompts.some((p) => p.includes("logistic regression"))).toBe(true);
    expect(prompts.some((p) => p.includes("k-means"))).toBe(true);
  });
});

describe("buildHistoryPayload", () => {
  it("filters empty turns and keeps only the most recent maxTurns items", () => {
    const turns: ChatTurn[] = [
      { id: "1", role: "user", content: "  first  " },
      { id: "2", role: "assistant", content: "" },
      { id: "3", role: "assistant", content: "second" },
      { id: "4", role: "user", content: "third" },
    ];
    expect(buildHistoryPayload(turns, 2)).toEqual([
      { role: "assistant", content: "second" },
      { role: "user", content: "third" },
    ]);
  });
});

describe("parseAnswerBlocks", () => {
  it("groups paragraphs and bullet lists cleanly", () => {
    const blocks = parseAnswerBlocks(
      "**Nov** leads at 25.35%.\n\n- Overall: 15.47%\n- Runner-up: Oct (20.95%)\n\nDone.",
    );
    expect(blocks).toEqual([
      expect.objectContaining({ kind: "paragraph", text: "**Nov** leads at 25.35%." }),
      expect.objectContaining({
        kind: "list",
        items: [
          expect.objectContaining({ text: "Overall: 15.47%", nested: false }),
          expect.objectContaining({ text: "Runner-up: Oct (20.95%)", nested: false }),
        ],
      }),
      expect.objectContaining({ kind: "paragraph", text: "Done." }),
    ]);
  });

  it("parses headings, horizontal rules, ordered lists, and nested bullets", () => {
    const blocks = parseAnswerBlocks(
      "### Project Overview\n\n* Top item\n  * Nested item\n\n---\n\n1. First question\n2. Second question",
    );
    expect(blocks).toEqual([
      expect.objectContaining({ kind: "heading", level: 3, text: "Project Overview" }),
      expect.objectContaining({
        kind: "list",
        items: [
          expect.objectContaining({ text: "Top item", nested: false }),
          expect.objectContaining({ text: "Nested item", nested: true }),
        ],
      }),
      expect.objectContaining({ kind: "divider" }),
      expect.objectContaining({
        kind: "ordered-list",
        items: [
          expect.objectContaining({ text: "First question", nested: false }),
          expect.objectContaining({ text: "Second question", nested: false }),
        ],
      }),
    ]);
  });
});

describe("parseInlineTokens", () => {
  it("tokenizes inline code, bold, and italics", () => {
    expect(parseInlineTokens("Target `Revenue` is **15.47%** (*binary*).")).toEqual([
      expect.objectContaining({ kind: "text", text: "Target " }),
      expect.objectContaining({ kind: "code", text: "Revenue" }),
      expect.objectContaining({ kind: "text", text: " is " }),
      expect.objectContaining({ kind: "bold", text: "15.47%" }),
      expect.objectContaining({ kind: "text", text: " (" }),
      expect.objectContaining({ kind: "italic", text: "binary" }),
      expect.objectContaining({ kind: "text", text: ")." }),
    ]);
  });
});
