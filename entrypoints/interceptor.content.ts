import { installNetworkInterceptor } from '@/lib/interceptor';
import { probe } from '@/lib/probe';

// MAIN-world content script: the only place that can wrap the page's own
// fetch/XHR (ESOD §4.2). Runs at document_start so it patches the network layer
// before claude.ai's app code captures its own references.
//
// TASK 0: every inspectable response is handed to the probe, which logs the raw
// stream structure to the page console. No adapter, no schema assumptions yet.
// Once the human reports what the stream contains, this wires to the Claude
// adapter + normalizer instead (build order step 1).
export default defineContentScript({
  matches: ['*://claude.ai/*'],
  world: 'MAIN',
  runAt: 'document_start',
  main() {
    console.log(
      '%c[TokenBurn] interceptor active [build B3] — Task 0 probe. Send a message on claude.ai and watch this console.',
      'color:#ff7a18;font-weight:bold',
    );
    installNetworkInterceptor((ctx) => {
      void probe(ctx);
    });
  },
});
