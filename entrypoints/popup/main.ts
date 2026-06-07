import { getAllBuckets, getMeta, type DailyBucket } from '@/lib/store';
import { localDate } from '@/lib/aggregator';

// Verification surface for step 1 — proves capture is persisting. The real
// heatmap dashboard + PNG export (build-order step 2) supersedes this view.

function sum(buckets: DailyBucket[], pick: (b: DailyBucket) => number): number {
  return buckets.reduce((acc, b) => acc + pick(b), 0);
}

function fmt(n: number): string {
  return n.toLocaleString('en-US');
}

function bucketSource(buckets: DailyBucket[]): string {
  const sources = new Set(buckets.map((b) => b.source));
  if (sources.size === 0) return 'estimate';
  if (sources.size === 1) return [...sources][0]!;
  return 'mixed';
}

function setText(id: string, text: string): void {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
}

async function render(): Promise<void> {
  const [buckets, meta] = await Promise.all([getAllBuckets(), getMeta()]);

  const loading = document.getElementById('loading');
  if (loading) loading.hidden = true;

  if (buckets.length === 0) {
    const empty = document.getElementById('empty');
    if (empty) empty.hidden = false;
    return;
  }

  const stats = document.getElementById('stats');
  if (stats) stats.hidden = false;

  const totalIn = sum(buckets, (b) => b.inputTokens);
  const totalOut = sum(buckets, (b) => b.outputTokens);
  const today = localDate(Date.now());
  const todayBuckets = buckets.filter((b) => b.date === today);
  const todayTotal = sum(todayBuckets, (b) => b.inputTokens + b.outputTokens);

  setText('lifetime', fmt(totalIn + totalOut));
  setText('streak', fmt(meta.currentStreak));
  setText('today', fmt(todayTotal));
  setText('requests', fmt(sum(buckets, (b) => b.requestCount)));
  setText('split-in', `in ${fmt(totalIn)}`);
  setText('split-out', `out ${fmt(totalOut)}`);
  setText('source', bucketSource(buckets));
}

void render();
