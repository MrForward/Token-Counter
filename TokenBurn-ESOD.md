# TokenBurn — Engineering Solution & Design (ESOD)

**Status:** Draft v0.1
**Owner:** KC
**Last updated:** 2026-06-07
**Companion doc:** TokenBurn-PRD.md

---

## 1. System overview

Two cleanly separated halves connected by a thin, versioned contract:

```
                          ┌─────────────────────────────────────────┐
                          │  BROWSER EXTENSION  (the data pipe)       │
                          │                                           │
 claude.ai traffic  ───▶  │  Interceptor → Adapter → Normalizer →     │
                          │  Aggregator → Local Store                 │
                          │                        │                  │
                          │                        ├──▶ Dashboard +   │
                          │                        │    Heatmap +     │
                          │                        │    PNG export    │ ← V1 ends here
                          │                        │                  │
                          │                        └──▶ Sync client   │
                          └────────────────────────────┬──────────────┘
                                                        │ (opt-in, V2)
                                                        ▼
                          ┌─────────────────────────────────────────┐
                          │  EDGE BACKEND  (the identity engine)      │
                          │  Cloudflare Worker + D1 + KV/Cache        │
                          │  - ingest daily aggregates                │
                          │  - precomputed leaderboard snapshots      │
                          └────────────────────────────┬──────────────┘
                                                        ▼
                          ┌─────────────────────────────────────────┐
                          │  WEB APP  (Cloudflare Pages, static)      │
                          │  leaderboard, public profiles, banner v2  │
                          └─────────────────────────────────────────┘
```

The **extension is the data pipe**; the **web app/backend is the identity engine**. V1 is the extension alone — no backend, no account, no cost beyond a domain.

## 2. Design principles (the decisions that make this enhanceable)

1. **Provider-adapter pattern.** Each provider (Claude, ChatGPT, Gemini) is an isolated adapter that knows two things: which requests are "its" requests, and how to extract usage from them. The core pipeline never learns provider-specific details. Adding a provider = adding one file.
2. **Normalized event schema.** Everything downstream of the adapter speaks one shape (`UsageEvent`). The aggregator, heatmap, store, and leaderboard are provider-agnostic.
3. **Local-first, sync-additive.** The local store is the source of truth for a single user. The backend is a *projection* for social features. The app degrades gracefully to fully-local with no backend.
4. **Capture mode is pluggable.** An adapter declares whether it provides `native` usage (server returned token integers) or `estimate` (we tokenize observed text). Same `UsageEvent` either way, with a `source` field so we never silently conflate the two.
5. **Zero-backend V1.** Cost and complexity are deferred until the social layer is actually wanted.

## 3. Component breakdown (extension)

- **Interceptor** — patches the page's network layer to observe request/response pairs on provider domains. Runs in the page's MAIN world (Manifest V3) because it must wrap the page's own `fetch`/`XHR`.
- **Adapter layer** — provider modules implementing a common interface (§6). Picks the matching adapter by URL, extracts a raw usage reading.
- **Normalizer** — maps a raw reading to a `UsageEvent`.
- **Aggregator** — folds events into daily buckets on write (service workers are ephemeral in MV3; never rely on in-memory state).
- **Local store** — `chrome.storage.local`. Holds daily aggregates, streak state, settings, and (V2) a sync cursor.
- **Renderer** — the dashboard page: heatmap + stats + canvas PNG export.
- **Sync client (V2)** — pushes daily aggregates to the edge backend when the user opts in.

## 4. Data capture — the core technical work

### 4.1 Why interception, not scraping

When you chat on claude.ai, the browser streams a response from an internal completion endpoint. The network layer carries structured data — potentially including a `usage` object with token integers — that the rendered DOM never shows cleanly. Intercepting the network layer is **more stable** than DOM scraping (API response schemas change far less than obfuscated CSS class names) and more privacy-minimizing: estimate mode inspects only the matching completion request/response locally, discards text after tokenization, and persists aggregates only.

### 4.2 MV3 main-world injection

Content scripts run in an isolated world and cannot wrap the page's `fetch`. We inject a script into the MAIN world (via `chrome.scripting.registerContentScripts` with `world: "MAIN"`, or an injected `<script>` tag) that:

1. Captures references to the original `window.fetch` and `XMLHttpRequest`.
2. Wraps them so each call to a provider endpoint is observed.
3. **Tees the response stream** so the page receives its data untouched while we inspect a parallel copy. For streaming responses, wrap the `ReadableStream` reader: pass each chunk straight through to the app and also feed it to the adapter. Do **not** fully buffer-then-forward (it would stall the UI) — inspect inline.
4. Posts only the extracted reading (or normalized event) to the isolated-world content script via `window.postMessage`, which relays to the service worker. **Raw text never leaves the page context** beyond what the adapter needs for that single extraction, and is discarded immediately after.

### 4.3 Extraction (Claude)

The public Anthropic Messages API streams SSE events where `message_start` carries `usage.input_tokens` and `message_delta` carries cumulative `usage.output_tokens`. The adapter watches for these and records the final counts at stream end (`message_stop`).

> **Spike 0 (do this first, before any other build work):** Confirm whether claude.ai's *consumer* completion endpoint returns the same `usage` structure. The consumer endpoint differs from the public API. Open DevTools → Network → send a message → inspect the SSE stream. Branch on the result:
>
> - **If usage integers are present →** `native` capture. Accurate, trivial. Proceed.
> - **If absent →** `estimate` capture: the interceptor still gives clean access to the request body (your prompt) and the streamed assistant text. Tokenize both with a per-provider approximation (OpenAI's tokenizer is open; Claude's is not, so use a calibrated heuristic). Less accurate, still far better than DOM scraping, and the adapter interface is identical.
>
> This single check determines V1 accuracy and must gate scope.

### 4.4 What we deliberately don't capture

System prompts, tool definitions, extended-thinking tokens, retrieved/memory context, and file/image processing are invisible at this layer. Observed counts will systematically undercount real usage (~40–60% coverage is a reasonable working assumption). This is acceptable *if every user is undercounted consistently* and we label honestly (PRD R2).

## 5. Data model

### 5.1 `UsageEvent` (normalized, transient)

```ts
interface UsageEvent {
  timestamp: number;      // ms epoch
  provider: 'claude' | 'openai' | 'gemini';
  model: string;          // e.g. "claude-opus-4-x"; "unknown" allowed
  inputTokens: number;
  outputTokens: number;
  source: 'native' | 'estimate';
}
```

### 5.2 Local store (chrome.storage.local)

```ts
// key: `daily:${YYYY-MM-DD}:${provider}:${model}`
interface DailyBucket {
  date: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  requestCount: number;
  source: 'native' | 'estimate' | 'mixed';
}

// key: `meta`
interface Meta {
  firstSeen: string;
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string;
  schemaVersion: number;   // migration guard
}

// key: `settings`
interface Settings {
  handle?: string;         // V2
  city?: string;           // V2
  syncEnabled: boolean;    // V2, default false
  showCity: boolean;       // V2
}
```

Aggregation is **idempotent on write** — a `UsageEvent` is folded into its bucket; the heatmap is derived from buckets at render time. `schemaVersion` guards future migrations so the store can evolve without data loss.

### 5.3 Backend (V2, Cloudflare D1)

```sql
-- one row per user, pseudonymous
CREATE TABLE users (
  handle      TEXT PRIMARY KEY,
  city        TEXT,
  show_city   INTEGER DEFAULT 1,
  created_at  INTEGER
);

-- daily aggregates, counts only — never content
CREATE TABLE daily_usage (
  handle      TEXT,
  date        TEXT,
  provider    TEXT,
  total_tokens INTEGER,
  PRIMARY KEY (handle, date, provider)
);
```

Leaderboards are **not** computed by live-querying this on every page load (that scales reads linearly with traffic and risks blowing free-tier limits during a viral spike). Instead a scheduled Worker (cron) recomputes leaderboard snapshots into KV every few minutes; the web app reads the cached snapshot. This decouples read cost from user count — the key cost-control decision (see §9).

## 6. Provider adapter contract (the extensibility seam)

```ts
interface ProviderAdapter {
  id: 'claude' | 'openai' | 'gemini';
  // does this request belong to this provider?
  matches(url: string, init?: RequestInit): boolean;
  // given the (teed) response stream + request, yield a reading
  extract(ctx: CaptureContext): Promise<RawUsageReading | null>;
  capabilities: { native: boolean; estimate: boolean };
}
```

Adding ChatGPT or Gemini in Phase 3 means writing one adapter file implementing this interface and registering it. The interceptor, normalizer, aggregator, store, heatmap, and backend require **zero changes**. This is the single most important design decision for "enhanceable tomorrow."

## 7. Heatmap rendering & PNG export

- **Grid:** calendar layout (weeks × days), GitHub-style structure but **not** GitHub's green palette (green is GitHub's brand; reusing it reads as derivative). Use the fire metaphor in the name: dark background, cells ramping dim ember → flame orange → white-hot by daily intensity.
- **Provider as color (Phase 3):** Claude orange, ChatGPT teal/green, Gemini blue. Multi-provider days render as blended/segmented cells — visually signals tool diversity with no text.
- **Intensity scale:** consider quantile bucketing (like GitHub) rather than linear, so a few huge days don't flatten everything else into "cold." Tie to PRD Q1 (raw vs normalized).
- **Export:** render to an offscreen `<canvas>` at exact target sizes — **1584×396** (LinkedIn cover) and **1500×500** (X/Twitter header) — then `canvas.toBlob()` → download. Fully client-side, $0, no server image pipeline.
- **Banner composition:** heatmap + lifetime total + current streak + small watermark URL (V1); + rank + city + tier (V2).

## 8. Sync API contract (V2)

Thin, versioned, counts-only.

```
POST /v1/sync
  body: { handle, days: [{ date, provider, totalTokens }], cursor }
  -> { ok, nextCursor }

GET  /v1/leaderboard?scope=global|city&city=...&window=7d|30d|lifetime
  -> served from precomputed KV snapshot
```

Versioned path (`/v1/`) so the extension and backend can evolve independently. Sync is incremental via `cursor` (only send days newer than last confirmed) to keep writes minimal.

## 9. Cost model — concrete

You asked specifically about where money is actually required. Here it is, honestly:

**Real one-time / fixed cost:**
- Domain: ~$10/yr (cheaper on a non-.com TLD).
- Chrome Web Store developer registration: one-time ~$5. (Firefox Add-ons: free.)

**That's the entire guaranteed spend: roughly $15.**

**Everything else runs on free tiers:**
- **Cloudflare Workers** — 100,000 requests/day free.
- **Workers KV** — 100k reads/day, 1k writes/day, 1GB free (used for cached leaderboard snapshots, which are read-heavy/write-light → ideal fit).
- **D1** — ~5GB storage, millions of row-reads/day, ~100k row-writes/day free.
- **Cloudflare Pages** — free static hosting for the web app.
- **No LLM/inference cost** — the product's core trick is that the data already exists in traffic we observe; we never call a model. This is what makes an unmonetized project sustainable.

**Why it stays ~$0 at scale:** the only write-heavy path is daily sync (one batched write per active user per day — 50k DAU ≈ 50k writes/day, comfortably inside D1's free write tier). Reads are the usual scaling risk, neutralized by serving leaderboards from precomputed KV snapshots instead of live queries (§5.3). A viral spike hits a cached object, not the database.

**Where cost *would* eventually appear:** sustained well past ~100k DAU, you'd move to Workers Paid (~$5/mo for 10M requests) and D1 paid tiers. That's a "nice problem to have" threshold, not a weekend concern.

## 10. Privacy & security

- **Counts only.** No prompt or response text is stored or transmitted. Text touched during `estimate` extraction is discarded immediately after tokenizing.
- **Pseudonymous.** No email/real name required for the social layer; handle is user-chosen.
- **Opt-in sync, default off.** Local-only users never touch the network.
- **City is coarse + optional.** IP-derived city default, editable, with a hide option.
- **Minimal host permissions.** Request access only to the specific provider domains. Explain that estimate mode processes matching completion text locally, discards it after tokenization, and stores aggregates only.

## 11. Extensibility map (how each future feature slots in without rework)

- **New provider** → one adapter file (§6). Core untouched.
- **Leaderboard / geo** → backend projection over existing local data; extension just flips on the sync client. Heatmap/store unchanged.
- **Tiers / badges** → pure presentation over totals already computed.
- **Share card (moment format)** → second canvas renderer reusing the same data; orthogonal to the ambient banner.
- **Cohort directory** → a consent flag on `users` + a filtered read over the existing snapshot.

Each is additive because the normalized schema and adapter seam absorb the variation.

## 12. Build order

0. **Spike 0** — validate Claude usage availability in the consumer stream (§4.3). Gates everything.
1. Interceptor + Claude adapter + normalizer + aggregator + local store (the pipe).
2. Heatmap renderer + PNG export at both banner sizes (the artifact). **← V1 ships here.**
3. Backend (Worker + D1 + KV snapshots) + sync client + handle/city + leaderboard.
4. ChatGPT + Gemini adapters + blended heatmap + provider split.
5. Cohort utilities, only if traction warrants.

Ship through step 2 this weekend. Steps 3+ are earned by adoption, not built on spec.

## 13. Open technical questions

- **TQ1:** Consumer endpoint usage availability (Spike 0). Hard dependency.
- **TQ2:** Stream-tee performance — confirm inline inspection adds no perceptible latency to the chat UI under long streaming responses.
- **TQ3:** MV3 service-worker lifecycle — verify aggregation-on-write survives worker eviction mid-stream (persist partial readings, finalize on `message_stop`).
- **TQ4:** Intensity scale — linear vs quantile (ties to PRD Q1; affects both heatmap legibility and leaderboard fairness).
- **TQ5:** Estimate-mode calibration for Claude (no public tokenizer) — how far off is a char/word heuristic vs ground truth, and is that error consistent enough for fair ranking?
