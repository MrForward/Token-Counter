import { installNetworkInterceptor } from '@/lib/interceptor';
import { dispatch } from '@/lib/dispatch';
import { WINDOW_TAG, type WindowUsageMessage } from '@/lib/messaging';
import { findAdapter } from '@/lib/providers';

// MAIN-world content script: the only place that can wrap the page's own
// fetch/XHR (ESOD §4.2). Runs at document_start so it patches the network layer
// before claude.ai captures its own references.
//
// Spike 0 is resolved (estimate capture), so this now runs the real pipeline:
// intercept → dispatch to the matching adapter → normalize → post the counts
// (never content) to the isolated relay, which forwards them to the aggregator.
const DEBUG = import.meta.env.DEV;

export default defineContentScript({
  matches: ['*://claude.ai/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    if (DEBUG) {
      console.info(
        '%c[TokenBurn] estimating locally; only token counts and metadata are stored.',
        'color:#ff7a18;font-weight:bold',
      );
    }
    installNetworkInterceptor(
      (ctx) => {
        dispatch(ctx)
          .then((event) => {
            if (!event) return;
            if (DEBUG) {
              console.info(
                `[TokenBurn] captured ${event.model}: in≈${event.inputTokens} out≈${event.outputTokens} (${event.source})`,
              );
            }
            const message: WindowUsageMessage = { tag: WINDOW_TAG, event };
            window.postMessage(message, window.location.origin);
          })
          .catch((err) => console.error('[TokenBurn] dispatch error', err));
      },
      (url, method) => findAdapter(url, method) !== undefined,
    );
  },
});
