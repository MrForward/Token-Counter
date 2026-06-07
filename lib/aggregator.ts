import type { UsageEvent } from './types';
import {
  bucketKey,
  getBucket,
  getMeta,
  putBucket,
  putMeta,
  type BucketSource,
  type DailyBucket,
  type Meta,
} from './store';

// Folds normalized events into daily buckets. Aggregation is idempotent on write
// and never relies on in-memory state across events — MV3 service workers are
// ephemeral (CLAUDE.md invariant 6; ESOD §5.2). The extraction completes in the
// page before the event is sent, so each fold is a single read-modify-write here.
//
// Writes are serialized through a promise chain so concurrent events (multiple
// tabs) can't lose updates to a read-modify-write race within a worker lifetime.

let writeQueue: Promise<void> = Promise.resolve();

export function foldEvent(event: UsageEvent): Promise<void> {
  const run = writeQueue.then(() => applyEvent(event));
  // Keep the chain alive even if one write rejects.
  writeQueue = run.catch(() => {});
  return run;
}

async function applyEvent(event: UsageEvent): Promise<void> {
  const date = localDate(event.timestamp);

  const key = bucketKey(date, event.provider, event.model);
  const existing = await getBucket(key);
  const bucket: DailyBucket = existing ?? {
    date,
    provider: event.provider,
    model: event.model,
    inputTokens: 0,
    outputTokens: 0,
    requestCount: 0,
    source: event.source,
  };
  bucket.inputTokens += event.inputTokens;
  bucket.outputTokens += event.outputTokens;
  bucket.requestCount += 1;
  bucket.source = mergeSource(bucket.source, event.source, existing !== undefined);
  await putBucket(key, bucket);

  const meta = await getMeta();
  await putMeta(updateStreak(meta, date));
}

/** A bucket holding both native and estimate events is reported as 'mixed'. */
function mergeSource(
  current: BucketSource,
  incoming: UsageEvent['source'],
  hadExisting: boolean,
): BucketSource {
  if (!hadExisting) return incoming;
  return current === incoming ? current : 'mixed';
}

function updateStreak(meta: Meta, date: string): Meta {
  if (!meta.firstSeen) meta.firstSeen = date;

  if (meta.lastActiveDate !== date) {
    const gap = meta.lastActiveDate ? dayDiff(meta.lastActiveDate, date) : Infinity;
    meta.currentStreak = gap === 1 ? meta.currentStreak + 1 : 1;
    meta.lastActiveDate = date;
  }
  if (meta.currentStreak > meta.longestStreak) meta.longestStreak = meta.currentStreak;
  return meta;
}

/** Local calendar date (YYYY-MM-DD) for a ms timestamp. */
export function localDate(ts: number): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Whole-day difference between two local YYYY-MM-DD dates (b - a). */
function dayDiff(a: string, b: string): number {
  const ta = Date.parse(`${a}T00:00:00`);
  const tb = Date.parse(`${b}T00:00:00`);
  return Math.round((tb - ta) / 86_400_000);
}
