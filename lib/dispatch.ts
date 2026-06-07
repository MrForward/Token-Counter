import type { CaptureContext, UsageEvent } from './types';
import { findAdapter } from './providers';
import { normalizeReading } from './normalize';

// Runs in the MAIN world. Routes a captured request to the matching provider
// adapter, extracts a raw reading, and normalizes it. Returns null (and drains
// the cloned stream) when no adapter claims the request, so clone buffers never
// leak on the many JSON/SSE responses we don't care about.
export async function dispatch(ctx: CaptureContext): Promise<UsageEvent | null> {
  const adapter = findAdapter(ctx.url, ctx.method);
  if (!adapter) {
    await ctx.stream?.cancel().catch(() => {});
    return null;
  }
  const reading = await adapter.extract(ctx);
  if (!reading) return null;
  return normalizeReading(adapter.id, reading, Date.now());
}
