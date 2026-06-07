// Service worker. Intentionally inert during Task 0 — the probe logs directly
// in the page's MAIN world, so nothing is relayed here yet. In build-order step
// 1 this becomes the aggregation-on-write sink (MV3 workers are ephemeral, so
// state is persisted per event, never held in memory — CLAUDE.md invariant 6).
export default defineBackground(() => {
  console.log('[TokenBurn] background ready');
});
