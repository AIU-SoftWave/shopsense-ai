import { describe, expect, it } from "vitest";

import { ApiError, getValidationIssues, normalizeApiBaseUrl } from "./api";
import type { ValidationIssue } from "./types";

const issues: ValidationIssue[] = [
  { loc: ["body", "Administrative"], msg: "Input should be a valid integer", type: "int_parsing" },
];

describe("getValidationIssues", () => {
  it("extracts a direct 422 detail array", () => {
    expect(getValidationIssues(new ApiError("Invalid input", 422, issues))).toEqual(issues);
  });

  describe("normalizeApiBaseUrl", () => {
    it("removes trailing slashes without changing the origin or path", () => {
      expect(normalizeApiBaseUrl("http://localhost:8000")).toBe("http://localhost:8000");
      expect(normalizeApiBaseUrl("https://example.com/api///")).toBe("https://example.com/api");
    });

    it("handles a very long slash suffix predictably", () => {
      const origin = "https://example.com/";
      expect(normalizeApiBaseUrl(origin + "/".repeat(100_000))).toBe("https://example.com");
    });
  });

  it("extracts a nested 422 detail array", () => {
    expect(getValidationIssues(new ApiError("Invalid input", 422, { detail: issues }))).toEqual(
      issues,
    );
  });

  it("returns no issues for non-validation or malformed errors", () => {
    expect(getValidationIssues(new ApiError("Bad request", 400, issues))).toEqual([]);
    expect(getValidationIssues(new ApiError("Invalid input", 422, { detail: "invalid" }))).toEqual(
      [],
    );
    expect(getValidationIssues(new Error("network failure"))).toEqual([]);
  });
});
