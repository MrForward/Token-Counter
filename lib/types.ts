// Core contracts. Everything downstream of an adapter speaks these shapes and
// knows nothing about Claude specifically (CLAUDE.md invariants 1 & 2).

/** Normalized, transient. Produced by the normalizer, folded by the aggregator. */
export interface UsageEvent {
  timestamp: number; // ms epoch
  provider: ProviderId;
  model: string; // e.g. "claude-opus-4-x"; "unknown" allowed
  inputTokens: number;
  outputTokens: number;
  source: CaptureSource;
}

export type ProviderId = 'claude' | 'openai' | 'gemini';

/**
 * native   = server returned token integers.
 * estimate = we tokenized observed text ourselves.
 * The two are never silently conflated (CLAUDE.md invariant 3).
 */
export type CaptureSource = 'native' | 'estimate';

/**
 * What the interceptor hands an adapter for a single observed request/response.
 * `stream` is a *clone* of the response body — reading it never affects what the
 * page receives (CLAUDE.md invariant 5; ESOD §4.2). The owner of this context
 * must eventually read or cancel `stream` so the clone buffer can drain.
 */
export interface CaptureContext {
  url: string;
  method: string;
  contentType: string | null;
  /** Request body if it was a plain string; undefined otherwise. */
  requestBody?: string;
  /** Cloned response body. Null for bodiless responses. */
  stream: ReadableStream<Uint8Array> | null;
}

/** Raw, pre-normalization reading an adapter extracts from a CaptureContext. */
export interface RawUsageReading {
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  source: CaptureSource;
}

/**
 * The single extensibility seam (CLAUDE.md invariant 1; ESOD §6).
 * Adding a provider = one new file implementing this, registered once. Core
 * (interceptor, normalizer, aggregator, store, renderer) requires zero changes.
 */
export interface ProviderAdapter {
  id: ProviderId;
  /** Does this request belong to this provider? */
  matches(url: string, init?: RequestInit): boolean;
  /** Given the cloned response stream + request, yield a reading (or null). */
  extract(ctx: CaptureContext): Promise<RawUsageReading | null>;
  capabilities: { native: boolean; estimate: boolean };
}
