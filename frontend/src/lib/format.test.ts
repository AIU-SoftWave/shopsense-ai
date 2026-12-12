import { describe, expect, it } from "vitest";

import { stripParentheticalSuffix } from "./format";

describe("stripParentheticalSuffix", () => {
  it("removes a parenthetical suffix and surrounding whitespace", () => {
    expect(stripParentheticalSuffix("Budget Conscious (Cluster 2)")).toBe("Budget Conscious");
  });

  it("keeps unmatched or unrelated text unchanged", () => {
    expect(stripParentheticalSuffix("Cluster (unclosed")).toBe("Cluster (unclosed");
    expect(stripParentheticalSuffix("Cluster")).toBe("Cluster");
  });

  it("preserves text after the matched parenthetical segment", () => {
    expect(stripParentheticalSuffix("Budget (Cluster 2) premium")).toBe("Budget premium");
  });

  it("handles long text with a parenthetical suffix deterministically", () => {
    const prefix = "Segment ".repeat(10_000);
    expect(stripParentheticalSuffix(`${prefix}(Cluster 1)`)).toBe(prefix.trimEnd());
  });
});
