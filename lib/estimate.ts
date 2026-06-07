// Token estimation for ESTIMATE-mode providers (ESOD §4.3 & TQ5).
//
// claude.ai's consumer endpoint returns no token integers (Spike 0 finding), so
// we approximate from observed text. Claude's tokenizer is not public, so this
// is a deliberately simple, calibratable heuristic — the widely-cited ~4
// characters/token rule of thumb for English prose.
//
// This is honest-by-construction: coverage is partial and consistently
// undercounts (system prompts, prior turns, extended thinking, tool calls, and
// retrieved context are all invisible at this layer — ESOD §4.4). The UI labels
// counts as observed estimates (PRD R2). Tune CHARS_PER_TOKEN here as
// ground-truth calibration lands; nothing else needs to change.

const CHARS_PER_TOKEN = 4;

export function estimateTokens(text: string): number {
  if (!text) return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.round(trimmed.length / CHARS_PER_TOKEN));
}
