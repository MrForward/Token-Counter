import type { ProviderId, RawUsageReading, UsageEvent } from './types';

// Maps a provider-specific raw reading into the normalized UsageEvent shape.
// Everything downstream (aggregator, store, renderer) speaks only UsageEvent and
// knows nothing about any specific provider (CLAUDE.md invariant 2).
export function normalizeReading(
  provider: ProviderId,
  reading: RawUsageReading,
  timestamp: number,
): UsageEvent {
  return {
    timestamp,
    provider,
    model: reading.model && reading.model.length > 0 ? reading.model : 'unknown',
    inputTokens: nonNegInt(reading.inputTokens),
    outputTokens: nonNegInt(reading.outputTokens),
    source: reading.source,
  };
}

function nonNegInt(n: number | undefined): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(n));
}
