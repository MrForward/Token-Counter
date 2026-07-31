# CLAUDE.md — TokenBurn

Project context for Claude Code. Read this first. The full specs are in
`TokenBurn-PRD.md` (product) and `TokenBurn-ESOD.md` (engineering) — those are
the source of truth; this file is the build contract and guardrails.

## What this is

A browser extension that passively captures AI token usage from claude.ai
network traffic and renders it as a GitHub-contribution-graph-style heatmap,
exportable as a LinkedIn/Twitter cover photo. Unmonetized personal project.

## Current scope: PHASE 1 ONLY

Build only the single-player, zero-backend loop:

1. Interceptor + Claude adapter + normalizer + aggregator + local store.
2. Heatmap renderer + PNG export at 1584×396 (LinkedIn) and 1500×500 (X).

**Do NOT build any of the following yet** (they are real future phases, not
omissions — building them now is a scope violation):
- No backend, no API, no sync, no database.
- No accounts, handles, or leaderboard.
- No geo/city features.
- No providers other than Claude.
- No share-card / social-post format (only the ambient banner).

## Stack

- **WXT + TypeScript** (MV3 framework). Use its main-world content script
  support, storage helpers, and Chrome+Firefox packaging.
- `chrome.storage.local` for persistence. No remote storage in Phase 1.
- Plain Canvas API for the banner export. No server-side image rendering.
- Keep the dashboard page simple — vanilla or a light view layer is fine;
  do not pull in a heavy UI framework for Phase 1.

## Architecture invariants (do not break these)

1. **Provider-adapter seam.** All provider-specific logic lives in one adapter
   file implementing the `ProviderAdapter` interface (ESOD §6). The
   interceptor, normalizer, aggregator, store, and renderer must remain
   provider-agnostic. Adding a provider later must be one new file with zero
   changes to core.
2. **Normalized `UsageEvent`.** Everything downstream of the adapter speaks the
   `UsageEvent` shape (ESOD §5.1). Nothing downstream knows about Claude
   specifically.
3. **Capture mode is pluggable.** The adapter declares `native` (server
   returned token integers) or `estimate` (tokenize observed text). Same
   `UsageEvent` either way, with a `source` field. Never silently conflate them.
4. **Counts only — never content.** No prompt or response text is ever stored
   or transmitted. In estimate mode, text is read to tokenize and discarded
   immediately. This is a hard rule.
5. **Network interception, not DOM scraping.** Capture from the network layer
   (wrap fetch/XHR in the MAIN world, tee the response stream). Never read the
   rendered conversation from the DOM.
6. **Aggregate on write.** MV3 service workers are ephemeral — never rely on
   in-memory state across events. Persist partial readings and finalize at
   stream end.
7. **`schemaVersion` guard** on the local store so the schema can evolve later
   without data loss.

## Build order

**Task 0 (do first): interceptor + logging harness.**
Wrap the page's fetch/XHR in the main world on claude.ai, tee the response
stream, and `console.log` the raw structure of the streamed events (event
names and any `usage`-like fields) — do NOT yet assume a schema. The goal is to
let the human load the unpacked extension, send one message on claude.ai, and
report back what the stream actually contains. This resolves whether we use
`native` or `estimate` capture before building the adapter for real.

Then, after the human reports the stream shape:

1. Claude adapter (native or estimate per findings) → normalizer → aggregator
   → local store. Add streak + lifetime totals.
2. Heatmap renderer (dark bg, ember→flame→white-hot intensity, quantile
   bucketing) + dashboard page + Canvas PNG export at both banner sizes +
   watermark. **Phase 1 ships here.**

## Testing reality

Claude Code cannot run this against claude.ai — there's no logged-in browser
session available to the agent. The loop is: you write code → the human loads
the unpacked extension in Chrome, exercises it on claude.ai, and reports
console output / behavior → you adapt. Write code that surfaces what it
captured (logging, a debug view) so the human can verify each step.

## Conventions

- Small, single-purpose files. One adapter per provider.
- Permissions: request only the specific provider host(s). Explain plainly
  that estimate mode processes completion text locally and stores aggregates,
  never conversation text.
- No telemetry, no analytics SDKs, no external calls in Phase 1.
