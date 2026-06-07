import { isWindowUsageMessage, RUNTIME_USAGE, type RuntimeUsageMessage } from '@/lib/messaging';

// Isolated-world content script. The MAIN-world interceptor can't reach
// extension APIs, so this bridge listens for the window message it posts and
// forwards the normalized event to the background aggregator (ESOD §4.2).
export default defineContentScript({
  matches: ['*://claude.ai/*'],
  main() {
    window.addEventListener('message', (e: MessageEvent) => {
      if (e.source !== window) return; // only same-window posts from our interceptor
      if (!isWindowUsageMessage(e.data)) return;
      const message: RuntimeUsageMessage = { type: RUNTIME_USAGE, event: e.data.event };
      // Fire-and-forget; background may be asleep and will wake to handle it.
      void chrome.runtime.sendMessage(message).catch(() => {});
    });
  },
});
