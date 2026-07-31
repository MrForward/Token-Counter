# TokenBurn — Product Requirements Document

**Status:** Draft v0.1
**Owner:** KC
**Last updated:** 2026-06-07
**Type:** Personal / open project (non-commercial)

---

## 1. One-liner

TokenBurn turns your AI usage into an ambient identity signal — a GitHub-contribution-graph-style heatmap of how much you burn across AI tools, designed to live on your LinkedIn/Twitter cover photo, with an opt-in pseudonymous global + city leaderboard.

## 2. The insight

Token consumption is becoming a social proxy for "AI seriousness" — the new GitHub commit graph. The cultural signal already exists (a hardware desk gadget that does nothing but display Claude Code token counts pulled 800+ GitHub stars and TechCrunch coverage in four days). Companies are informally reading AI usage as a readiness metric. What's missing is a clean, credible, *ambient* way to wear that signal.

The strategic bet is **ambient permanence over published moments.** A share card is a 6-hour spike of attention you have to manufacture each time. A cover photo is infrastructure on your identity — it works passively on every profile visit, every comment, every connection request, and spreads through *being seen on other people's profiles* (the Linktree loop) rather than through people choosing to post it.

## 3. Goals

- Give a single user value on **day one with one week of their own data** — no network effect required.
- Make the artifact (the heatmap banner) genuinely beautiful and worth keeping on a profile.
- Measure honestly. Where the number is an estimate, never imply it's exact.
- Build a system where adding a provider, a leaderboard, or a geo dimension is additive, not a rewrite.
- Keep infra cost at effectively **$0 until meaningful scale** (this is unmonetized).

## 4. Non-goals

- Not a billing/cost dashboard for developers (Claude Code `/stats`, the API Console, and ccusage already own that).
- Not trying to rank *all* AI users — only those who opt into competitive tracking (the LeetCode model: anonymous on-platform, voluntarily de-anonymized when you put your rank on LinkedIn).
- Not capturing or transmitting conversation content, ever.
- Not monetized. No ads, no paywall, no data resale. Any cohort value (beta-tester pool, hiring signal) is latent optionality, never an extraction mechanism.

## 5. Target users

**Primary (V1):** AI power users who chat daily in consumer apps and treat usage as a flex — builders, PMs, indie hackers, AI-curious engineers. The people who already keep a GitHub graph healthy.

**Secondary (V2+):** the broader "I want to look like I build with AI" professional crowd who'll adopt the cover photo as identity signalling even if they don't care about the underlying numbers.

## 6. Product principles

1. **Ambient over active** — the highest-value surface is the cover photo, not a feed post.
2. **Local-first** — data lives in the user's browser; sync is opt-in and additive. This protects privacy *and* defers infra cost to only the users who opt in.
3. **Privacy as a feature** — estimate mode processes prompt and visible-response text locally, discards it immediately, and stores only counts plus capture metadata. This is a trust pitch, not a footnote.
4. **Honest measurement** — partial coverage is fine; pretending it's complete is not. Every number carries an implicit "as observed" caveat, surfaced where it matters.
5. **Pseudonymous by default** — handles like LeetCode, no real names required, user-chosen.

## 7. Core user journeys

**J1 — First run (V1):**
Install extension → it starts counting silently in the background → user keeps using Claude as normal → after a few days opens the extension dashboard → sees a heatmap filling in → exports a 1584×396 PNG → sets it as their LinkedIn cover.

**J2 — Return loop (V1):**
User comes back the next week because (a) their heatmap has new data, (b) their streak is growing, and (c) they want to re-export an updated banner. The streak creates loss aversion — but unlike Duolingo, it maintains itself as long as they use AI at all, which they already do.

**J3 — Discovery loop (V1→V2):**
A profile visitor sees an unfamiliar flame-colored heatmap banner with a small watermark URL → curiosity click → lands on the site → installs. Acquisition through ambient visibility, not persuasion.

**J4 — Leaderboard (V2):**
User opts into sync, picks a pseudonymous handle and city → appears on global + city leaderboards → checks rank, climbs tiers (1M Club, 10M Club) → city-vs-city competition drives repeat visits and tagging.

## 8. Functional requirements

### Phase 1 — Weekend V1 (Claude only, zero backend)

- **FR1.1** Capture per-response token counts from claude.ai network traffic (see ESOD §4). Capture must be passive and require no user action per message.
- **FR1.2** Normalize every captured event to `{timestamp, provider, model, inputTokens, outputTokens, requestCount}`.
- **FR1.3** Aggregate locally into daily buckets per provider+model.
- **FR1.4** Compute a current streak (consecutive days with ≥1 captured request) and lifetime totals.
- **FR1.5** Render a heatmap (calendar grid) in the extension's own dashboard page. No backend, no account.
- **FR1.6** Export the heatmap as a PNG at LinkedIn cover dimensions (1584×396) and X/Twitter header dimensions (1500×500), client-side via canvas.
- **FR1.7** Banner shows: heatmap, lifetime total, current streak, and a small `tokenburn` watermark/URL.
- **FR1.8** A clear in-product note that counts reflect observed usage in the browser and may not equal billed/internal tokens.

**V1 explicitly excludes:** leaderboard, geo, multi-provider, accounts, sync, share cards. Ship the single-player loop first; it's complete and useful alone.

### Phase 2 — Social layer (backend, opt-in)

- **FR2.1** Pseudonymous handle creation (user-chosen, uniqueness-checked, no email required).
- **FR2.2** Opt-in sync: push daily aggregates (counts only) to backend.
- **FR2.3** City selection (default from IP geolocation, fully editable, "hide city" allowed).
- **FR2.4** Global leaderboard + per-city leaderboard, ranked by a chosen window (7d / 30d / lifetime).
- **FR2.5** Tier badges (e.g. 1M / 10M / 100M Club) reflected on the banner.
- **FR2.6** Banner gains rank + city + tier; still exportable client-side.

### Phase 3 — Multi-provider + richer identity

- **FR3.1** Add ChatGPT and Gemini adapters (one adapter each, core untouched — see ESOD §6).
- **FR3.2** Provider encoded as color in the heatmap (Claude orange, ChatGPT teal/green, Gemini blue); multi-provider days render as blended cells, visually signalling "I use multiple tools" with zero text.
- **FR3.3** Provider-split summary ("73% Claude / 22% ChatGPT / 5% Gemini") as an identity element.
- **FR3.4** Optional share card variant for one-off posts (the moment format), distinct from the ambient banner.

### Phase 4 — Latent cohort utilities (only if traction warrants)

- **FR4.1** Optional opt-in "open to AI beta testing / opportunities" flag on a profile.
- **FR4.2** City and tier filters become a browsable directory of high-signal AI users (consent-gated).

## 9. Success metrics

Because this is unmonetized, success = adoption + the artifact spreading, not revenue.

- **Activation:** % of installs that export at least one banner within 7 days. (Target: this is the real funnel — capture is automatic, so the only user action is export.)
- **Retention:** D7 / D30 — is the extension still capturing? (Proxy: did the user keep AI use *and* keep the extension.)
- **Spread:** banners-in-the-wild — count via watermark-URL referral traffic. This is the GitHub-graph loop made measurable.
- **Social-layer opt-in rate** (V2): % of active users who create a handle and join the leaderboard.
- **Geo density** (V2): cities with ≥10 users — the threshold where city-vs-city competition becomes fun rather than sad.

## 10. Risks & open questions

- **R1 (critical):** Does claude.ai's consumer completion endpoint actually return usage token counts in its stream? If not, V1 falls back to estimating from intercepted text (still cleaner than DOM scraping). This must be validated *before* committing scope — see ESOD §4, Spike 0.
- **R2:** Coverage is partial by nature (system prompts, thinking tokens, tool calls, retrieved context are invisible). Leaderboard integrity depends on all users being undercounted *consistently*. Mitigate by ranking on observed tokens uniformly and labelling honestly.
- **R3:** Cold start — a leaderboard with 3 people is sad. Mitigated structurally: V1 delivers single-player value, so the leaderboard is gravy that only ships once your own LinkedIn audience can seed 50–100 users across 10+ cities.
- **R4:** Platform risk — any provider could ship a native "AI Wrapped" and obsolete this. Accepted; this is a fun/signal project, not a defensible business.
- **R5:** ToS gray area — extensions reading the user's own traffic in their own browser is generally defensible, but the providers' terms may restrict automated access. Worth a plain-language disclosure to users; not legal advice.
- **Q1:** Should the heatmap measure raw token volume, or normalize (e.g. tokens/active-day) so casual-but-consistent users aren't crushed by a few power users? Affects leaderboard fun.
- **Q2:** Streak definition — any request, or a minimum daily threshold? Threshold prevents trivial streak-gaming but adds friction.

## 11. Roadmap summary

| Phase | Theme | Backend? | Real $ cost |
|---|---|---|---|
| 1 | Single-player Claude heatmap + banner | No | Domain + Chrome dev fee only |
| 2 | Pseudonymous leaderboard + geo + sync | Yes (Cloudflare free tier) | ~$0 until scale |
| 3 | Multi-provider + blended heatmap + share card | Same | ~$0 |
| 4 | Consent-gated cohort utilities | Same | ~$0 |

Ship Phase 1 this weekend. Everything after is justified by traction, not built on spec.
