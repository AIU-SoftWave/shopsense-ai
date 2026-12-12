import { afterEach, describe, expect, it, vi } from "vitest";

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

describe("chatWithAssistant", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("posts JSON payload to /api/chat and uses the 35s chat timeout", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://localhost:8000");
    const apiMod = await import("./api");

    expect(apiMod.CHAT_REQUEST_TIMEOUT_MS).toBe(35_000);
    const mockResponse = {
      answer: "November converts at 25.35%.",
      mode: "fallback",
      model: null,
      sources: ["eda_summary.json"],
      tools_used: ["get_monthly_conversion"],
      evidence: [],
      grounded: true,
      fallback_reason: null,
    };
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        new Response(JSON.stringify(url.endsWith("/health") ? { status: "ok" } : mockResponse), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await apiMod.chatWithAssistant({
      message: "Which month converts highest?",
      history: [{ role: "user", content: "Hello" }],
    });
    expect(result.answer).toBe("November converts at 25.35%.");
    // First call is the one-time backend warm-up ping, then the chat request.
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe("http://localhost:8000/health");
    const [url, init] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:8000/api/chat");
    expect(init.method).toBe("POST");
  });
});
