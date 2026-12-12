import type {
  BatchResponse,
  ChatRequest,
  ChatResponse,
  HealthResponse,
  OverviewResponse,
  PredictionResponse,
  SegmentsResponse,
  SessionInput,
  ValidationIssue,
  WhatIfRequest,
  WhatIfResponse,
} from "./types";
import { createWarmup } from "./warmup";

const configuredBaseUrl = process.env.NEXT_PUBLIC_API_URL;

export class ApiConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiConfigError";
  }
}

export class ApiError extends Error {
  readonly status: number;
  readonly detail: unknown;

  constructor(message: string, status: number, detail: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export const API_REQUEST_TIMEOUT_MS = 15_000;
export const CHAT_REQUEST_TIMEOUT_MS = 35_000;

export class ApiTimeoutError extends ApiError {
  constructor(timeoutMs: number = API_REQUEST_TIMEOUT_MS) {
    super(
      `The ShopSense API did not respond within ${Math.round(
        timeoutMs / 1000,
      )} seconds. Confirm the backend is running and responsive.`,
      0,
      null,
    );
    this.name = "ApiTimeoutError";
  }
}

export function getApiBaseUrl(): string {
  const raw = configuredBaseUrl?.trim();
  if (!raw) {
    throw new ApiConfigError(
      "NEXT_PUBLIC_API_URL is not configured. Set it in your environment (for example frontend/.env.local) to the FastAPI backend URL, then rebuild.",
    );
  }
  return normalizeApiBaseUrl(raw);
}

export function normalizeApiBaseUrl(raw: string): string {
  let normalized = raw;
  while (normalized.endsWith("/")) {
    normalized = normalized.slice(0, -1);
  }
  return normalized;
}

async function readBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function messageFromBody(body: unknown, status: number): string {
  if (typeof body === "string" && body.trim()) {
    return body;
  }
  if (body && typeof body === "object" && "detail" in body) {
    const detail = (body as { detail: unknown }).detail;
    if (typeof detail === "string") {
      return detail;
    }
    if (Array.isArray(detail)) {
      const parts = detail
        .map((item) => {
          if (item && typeof item === "object" && "msg" in item) {
            const loc = "loc" in item && Array.isArray(item.loc) ? item.loc.join(".") : "";
            const msg = String((item as { msg: unknown }).msg);
            return loc ? `${loc}: ${msg}` : msg;
          }
          return typeof item === "string" ? item : "";
        })
        .filter(Boolean);
      if (parts.length) {
        return parts.join("; ");
      }
    }
  }
  return `Request failed with status ${status}.`;
}

async function rawRequest<T>(
  path: string,
  init?: RequestInit,
  timeoutMs: number = API_REQUEST_TIMEOUT_MS,
): Promise<T> {
  const base = getApiBaseUrl();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(`${base}${path}`, {
      ...init,
      cache: "no-store",
      signal: controller.signal,
    });
    body = await readBody(response);
  } catch {
    if (controller.signal.aborted) {
      throw new ApiTimeoutError(timeoutMs);
    }
    throw new ApiError(
      "Could not reach the ShopSense API. Confirm the backend is running and NEXT_PUBLIC_API_URL points to it.",
      0,
      null,
    );
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw new ApiError(messageFromBody(body, response.status), response.status, body);
  }
  return body as T;
}

/** Per-attempt timeout for warm-up health pings while the backend cold starts. */
const WARMUP_PING_TIMEOUT_MS = 20_000;

export const backendWarmup = createWarmup({
  ping: () => rawRequest<HealthResponse>("/health", undefined, WARMUP_PING_TIMEOUT_MS),
});

async function request<T>(
  path: string,
  init?: RequestInit,
  timeoutMs: number = API_REQUEST_TIMEOUT_MS,
): Promise<T> {
  // Configuration errors should surface immediately, not after a warm-up.
  getApiBaseUrl();
  await backendWarmup.ensureAwake();
  return rawRequest<T>(path, init, timeoutMs);
}

function jsonRequest<T>(
  path: string,
  payload: unknown,
  timeoutMs: number = API_REQUEST_TIMEOUT_MS,
): Promise<T> {
  return request<T>(
    path,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    timeoutMs,
  );
}

export function getHealth(): Promise<HealthResponse> {
  return request<HealthResponse>("/health");
}

export function getOverview(): Promise<OverviewResponse> {
  return request<OverviewResponse>("/api/overview");
}

export function getSegments(): Promise<SegmentsResponse> {
  return request<SegmentsResponse>("/api/segments");
}

export function predictSession(session: SessionInput): Promise<PredictionResponse> {
  return jsonRequest<PredictionResponse>("/api/predict", session);
}

export function chatWithAssistant(payload: ChatRequest): Promise<ChatResponse> {
  return jsonRequest<ChatResponse>("/api/chat", payload, CHAT_REQUEST_TIMEOUT_MS);
}

export function predictWhatIf(payload: WhatIfRequest): Promise<WhatIfResponse> {
  return jsonRequest<WhatIfResponse>("/api/what-if", payload);
}

export function predictBatch(file: File): Promise<BatchResponse> {
  const form = new FormData();
  form.append("file", file);
  return request<BatchResponse>("/api/predict-batch", {
    method: "POST",
    body: form,
  });
}

export function getValidationIssues(error: unknown): ValidationIssue[] {
  if (!(error instanceof ApiError) || error.status !== 422) {
    return [];
  }
  const detail = error.detail;
  if (Array.isArray(detail)) {
    return detail as ValidationIssue[];
  }
  if (
    detail &&
    typeof detail === "object" &&
    "detail" in detail &&
    Array.isArray((detail as { detail: unknown }).detail)
  ) {
    return (detail as { detail: ValidationIssue[] }).detail;
  }
  return [];
}

export function toErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof ApiConfigError) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "An unexpected error occurred.";
}
