import { foldEvent } from '@/lib/aggregator';
import { isRuntimeUsageMessage } from '@/lib/messaging';

// Service worker: the aggregation-on-write sink. Ephemeral by design — it holds
// no state, just folds each incoming event into chrome.storage.local and exits
// (CLAUDE.md invariant 6).
export default defineBackground(() => {
  chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || !isRuntimeUsageMessage(message)) return false;
    foldEvent(message.event)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => {
        console.error('[TokenBurn] aggregate error', err);
        sendResponse({ ok: false });
      });
    return true; // keep the channel open for the async response
  });
});
