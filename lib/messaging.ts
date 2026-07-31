import type { UsageEvent } from './types';

// Two hops carry a captured event from the page to the service worker
// (ESOD §4.2): MAIN-world interceptor → isolated content script via
// window.postMessage, then → background via chrome.runtime. Only the normalized
// UsageEvent (counts, never content) ever crosses these boundaries.

/** Tag on window.postMessage payloads so the relay ignores unrelated messages. */
export const WINDOW_TAG = 'tokenburn:usage' as const;

export interface WindowUsageMessage {
  tag: typeof WINDOW_TAG;
  event: UsageEvent;
}

/** chrome.runtime message type from relay → background. */
export const RUNTIME_USAGE = 'tokenburn:usage' as const;

export interface RuntimeUsageMessage {
  type: typeof RUNTIME_USAGE;
  event: UsageEvent;
}

const PROVIDERS = new Set(['claude', 'openai', 'gemini']);
const SOURCES = new Set(['native', 'estimate']);
const MAX_TOKENS_PER_EVENT = 100_000_000;

export function isUsageEvent(value: unknown): value is UsageEvent {
  if (typeof value !== 'object' || value === null) return false;
  const event = value as Record<string, unknown>;
  return (
    typeof event.timestamp === 'number' &&
    Number.isSafeInteger(event.timestamp) &&
    event.timestamp > 0 &&
    typeof event.provider === 'string' &&
    PROVIDERS.has(event.provider) &&
    typeof event.model === 'string' &&
    event.model.length > 0 &&
    event.model.length <= 120 &&
    isTokenCount(event.inputTokens) &&
    isTokenCount(event.outputTokens) &&
    typeof event.source === 'string' &&
    SOURCES.has(event.source)
  );
}

function isTokenCount(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_TOKENS_PER_EVENT
  );
}

export function isWindowUsageMessage(data: unknown): data is WindowUsageMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { tag?: unknown }).tag === WINDOW_TAG &&
    isUsageEvent((data as { event?: unknown }).event)
  );
}

export function isRuntimeUsageMessage(data: unknown): data is RuntimeUsageMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { type?: unknown }).type === RUNTIME_USAGE &&
    isUsageEvent((data as { event?: unknown }).event)
  );
}
