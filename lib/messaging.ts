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

export function isWindowUsageMessage(data: unknown): data is WindowUsageMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    (data as { tag?: unknown }).tag === WINDOW_TAG &&
    typeof (data as { event?: unknown }).event === 'object'
  );
}
