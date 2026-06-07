import type { ProviderAdapter } from '../types';
import { claudeAdapter } from './claude';

// The adapter registry — the only place that knows which providers exist.
// Phase 1 is Claude-only. Adding ChatGPT/Gemini later (Phase 3) is: write the
// adapter file, add it to this array. Nothing else changes (ESOD §6, §11).
export const adapters: ProviderAdapter[] = [claudeAdapter];

export function findAdapter(url: string, method: string): ProviderAdapter | undefined {
  return adapters.find((a) => a.matches(url, { method }));
}
