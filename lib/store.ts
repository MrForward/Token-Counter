import type { CaptureSource, ProviderId } from './types';

// Local store over chrome.storage.local (ESOD §5.2). Daily aggregates keyed by
// date+provider+model; a single `meta` record for streak/firstSeen; `settings`
// reserved (V2). `schemaVersion` guards future migrations so the store can
// evolve without data loss (CLAUDE.md invariant 7).

export const SCHEMA_VERSION = 1;

const DAILY_PREFIX = 'daily:';
const META_KEY = 'meta';
const SETTINGS_KEY = 'settings';

/** A bucket may aggregate native + estimate events over its lifetime. */
export type BucketSource = CaptureSource | 'mixed';

export interface DailyBucket {
  date: string; // YYYY-MM-DD (local)
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  requestCount: number;
  source: BucketSource;
}

export interface Meta {
  firstSeen: string;
  currentStreak: number;
  longestStreak: number;
  lastActiveDate: string;
  schemaVersion: number;
}

export interface Settings {
  handle?: string; // V2
  city?: string; // V2
  syncEnabled: boolean; // V2, default false
  showCity: boolean; // V2
}

export function bucketKey(date: string, provider: ProviderId | string, model: string): string {
  return `${DAILY_PREFIX}${date}:${provider}:${model}`;
}

export function defaultMeta(): Meta {
  return {
    firstSeen: '',
    currentStreak: 0,
    longestStreak: 0,
    lastActiveDate: '',
    schemaVersion: SCHEMA_VERSION,
  };
}

export function defaultSettings(): Settings {
  return { syncEnabled: false, showCity: true };
}

// ---- low-level access ------------------------------------------------------

async function getKey<T>(key: string): Promise<T | undefined> {
  const result = await chrome.storage.local.get(key);
  return result[key] as T | undefined;
}

async function setKey(key: string, value: unknown): Promise<void> {
  await chrome.storage.local.set({ [key]: value });
}

export async function getBucket(key: string): Promise<DailyBucket | undefined> {
  return getKey<DailyBucket>(key);
}

export async function putBucket(key: string, bucket: DailyBucket): Promise<void> {
  await setKey(key, bucket);
}

export async function getMeta(): Promise<Meta> {
  return (await getKey<Meta>(META_KEY)) ?? defaultMeta();
}

export async function putMeta(meta: Meta): Promise<void> {
  await setKey(META_KEY, meta);
}

export async function getSettings(): Promise<Settings> {
  return (await getKey<Settings>(SETTINGS_KEY)) ?? defaultSettings();
}

/** All daily buckets, for derived views (heatmap, lifetime totals, streak). */
export async function getAllBuckets(): Promise<DailyBucket[]> {
  const all = await chrome.storage.local.get(null);
  const out: DailyBucket[] = [];
  for (const [k, v] of Object.entries(all)) {
    if (k.startsWith(DAILY_PREFIX) && v && typeof v === 'object') {
      out.push(v as DailyBucket);
    }
  }
  return out;
}
