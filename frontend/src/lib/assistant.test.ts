import { describe, expect, it } from "vitest";

import {
  SUGGESTED_QUESTIONS,
  buildHistoryPayload,
  parseAnswerBlocks,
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
      { kind: "paragraph", text: "**Nov** leads at 25.35%." },
      { kind: "list", items: ["Overall: 15.47%", "Runner-up: Oct (20.95%)"] },
      { kind: "paragraph", text: "Done." },
    ]);
  });
});
