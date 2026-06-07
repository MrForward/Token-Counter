# TokenBurn

Passively captures AI token usage from claude.ai network traffic and (soon)
renders it as a fire-themed contribution heatmap, exportable as a LinkedIn/X
cover photo. **Reads token counts, not your conversations.**

Phase 1: single-player, Claude only, zero backend. See `TokenBurn-PRD.md`
(product) and `TokenBurn-ESOD.md` (engineering) for the full specs, and
`CLAUDE.md` for the build contract.

## Status: Task 0 — the interception probe

This is the gating spike (ESOD Spike 0 / §4.3). Before the real Claude adapter
can be written, we need to know whether claude.ai's consumer completion stream
returns **token integers** (→ `native` capture) or **not** (→ `estimate`
capture). This build wraps the page's `fetch`/XHR in the MAIN world, clones each
response stream without touching what the page receives, and logs the raw SSE
structure to the page console.

## Develop

```bash
npm install
npm run dev        # launches Chrome with the extension loaded (Firefox: npm run dev:firefox)
npm run build      # production build → .output/chrome-mv3
npm run compile    # type-check only
```

### Load the built extension manually

1. `npm run build`
2. Chrome → `chrome://extensions` → enable **Developer mode**
3. **Load unpacked** → select `.output/chrome-mv3`

## How to run Task 0 and what to report back

1. Load the extension (above).
2. Open <https://claude.ai>, open DevTools → **Console** (the page console, not
   the service worker).
3. You should see: `[TokenBurn] interceptor active — Task 0 probe.`
4. Send **one** message in a chat.
5. Watch the console. For the completion stream you'll get:
   - `event "<name>" shape: {...}` — the skeleton of each SSE event type
     (string values are redacted to `<str:LEN>`; no conversation text is logged).
   - A collapsed **SSE summary** group with `event counts` and, if present, a
     table of **usage/token-like fields** and their values.

**Report back:**
- The list of event names (the `event counts` object).
- Whether a usage/token table appeared, and if so the field paths + values
  (e.g. `message_start … usage.input_tokens = 14`).
- If it says *"No usage/token fields seen → likely ESTIMATE capture"*, report
  that too.

That single result decides `native` vs `estimate` and unblocks build-order
step 1 (Claude adapter → normalizer → aggregator → local store).

## Privacy

No prompt or response text is ever stored or transmitted. In the probe, stream
text is parsed only to discover structure, with string values redacted by
length before logging, and discarded immediately. Capture is from the network
layer, never the DOM. Host access is limited to `claude.ai`.
