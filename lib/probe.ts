import type { CaptureContext } from './types';

// TASK 0 — the logging harness (CLAUDE.md "Build order", ESOD Spike 0 / §4.3).
//
// Goal: let a human load the unpacked extension, send ONE message on claude.ai,
// and read back what the response stream actually contains — WITHOUT assuming a
// schema. This resolves `native` vs `estimate` capture before the real adapter
// is written. It does this by:
//
//   - parsing the SSE stream into events,
//   - reporting the set of distinct event names,
//   - printing the *skeleton* of each event's data (keys, with string values
//     redacted to "<str:LEN>" so conversation text is never logged), and
//   - surfacing every path whose key looks like usage/token/model/stop_reason,
//     with its actual value (integers/short strings only).
//
// This is discovery-only. It is replaced by the Claude adapter in step 1.

/** Keys worth surfacing verbatim while hunting for usage data. */
const SIGNAL_KEY = /token|usage|stop_reason|model|count|billing|credit|quota/i;

/** String values longer than this are redacted in skeletons (privacy + noise). */
const REDACT_OVER = 24;

export async function probe(ctx: CaptureContext): Promise<void> {
  const ct = ctx.contentType ?? '';
  const isSse = ct.includes('event-stream');
  const isJson = ct.includes('json');

  if (!ctx.stream || (!isSse && !isJson)) {
    await ctx.stream?.cancel().catch(() => {});
    return;
  }

  if (isSse) await probeSse(ctx);
  else await probeJson(ctx);
}

async function probeSse(ctx: CaptureContext): Promise<void> {
  // Spike 0 resolved to ESTIMATE capture, so we now also need the request shape
  // to locate the user's prompt for input-token estimation. Log its skeleton
  // (string values >24 chars redacted to <str:LEN>, so a long prompt never
  // appears verbatim; a short one like "hello" reveals which field holds it).
  if (ctx.requestBody) {
    try {
      console.log('[TokenBurn][probe] request body shape:', skeleton(JSON.parse(ctx.requestBody)));
    } catch {
      console.log('[TokenBurn][probe] request body (non-JSON), length:', ctx.requestBody.length);
    }
  }

  const reader = ctx.stream!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const eventCounts = new Map<string, number>();
  const seenSkeletons = new Set<string>();
  const signals: Array<{ event: string; path: string; value: unknown }> = [];
  let rawHead = ''; // un-normalized head of the stream, for delimiter diagnosis

  const handleBlock = (block: string) => {
    const { event, data } = parseSseBlock(block);
    if (data === null) return;
    eventCounts.set(event, (eventCounts.get(event) ?? 0) + 1);

    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      return; // non-JSON data line; ignore for structure discovery
    }

    // Print each event type's skeleton exactly once.
    if (!seenSkeletons.has(event)) {
      seenSkeletons.add(event);
      console.log(`[TokenBurn][probe] event "${event}" shape:`, skeleton(parsed));
    }

    for (const hit of findSignals(parsed)) {
      signals.push({ event, path: hit.path, value: hit.value });
    }
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      if (rawHead.length < 2000) rawHead += chunk;
      // Normalize CRLF → LF so the blank-line split is delimiter-agnostic.
      buffer += chunk;
      buffer = buffer.replace(/\r\n/g, '\n');
      // SSE events are separated by a blank line.
      let sep: number;
      while ((sep = buffer.indexOf('\n\n')) !== -1) {
        handleBlock(buffer.slice(0, sep));
        buffer = buffer.slice(sep + 2);
      }
    }
    if (buffer.trim()) handleBlock(buffer);
  } catch (err) {
    console.error('[TokenBurn][probe] stream read error', err);
  } finally {
    reader.releaseLock();
  }

  const totalEvents = [...eventCounts.values()].reduce((a, b) => a + b, 0);
  console.groupCollapsed(`[TokenBurn][probe] SSE summary [build B4] — ${ctx.method} ${shortUrl(ctx.url)}`);
  console.log(`events parsed: ${totalEvents} across ${eventCounts.size} type(s)`);
  console.log('event counts:', Object.fromEntries(eventCounts));
  // If we parsed too few events, our delimiter assumption is wrong — dump the
  // raw framing (conversation text redacted, CR/LF made visible) so we can see
  // exactly how claude.ai separates events.
  if (totalEvents < 2 && rawHead) {
    console.log(
      '%c[diagnostic] too few events parsed — raw stream framing follows (text redacted):',
      'color:#ff5555;font-weight:bold',
    );
    console.log(visibleFraming(redactContent(rawHead)));
  }
  if (signals.length) {
    console.log('%cusage/token-like fields found:', 'color:#ff7a18;font-weight:bold');
    console.table(signals);
  } else {
    console.log(
      '%cNo usage/token fields seen in this stream → likely ESTIMATE capture.',
      'color:#ffb347',
    );
  }
  console.groupEnd();
}

async function probeJson(ctx: CaptureContext): Promise<void> {
  const text = await new Response(ctx.stream).text().catch(() => '');
  if (!text) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return;
  }
  const signals = findSignals(parsed);
  if (!signals.length) return; // only report JSON responses that look relevant
  console.groupCollapsed(`[TokenBurn][probe] JSON — ${ctx.method} ${shortUrl(ctx.url)}`);
  console.log('shape:', skeleton(parsed));
  console.table(signals);
  console.groupEnd();
}

// ---- SSE parsing -----------------------------------------------------------

function parseSseBlock(block: string): { event: string; data: string | null } {
  let event = 'message';
  const dataLines: string[] = [];
  for (const raw of block.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (line.startsWith(':')) continue; // comment/heartbeat
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
  }
  return { event, data: dataLines.length ? dataLines.join('\n') : null };
}

// ---- structure helpers -----------------------------------------------------

/** A value with all strings redacted by length and arrays/objects summarized. */
function skeleton(value: unknown, depth = 0): unknown {
  if (depth > 4) return '…';
  if (typeof value === 'string') {
    return value.length <= REDACT_OVER ? value : `<str:${value.length}>`;
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
    return value;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return [];
    return [skeleton(value[0], depth + 1), ...(value.length > 1 ? [`…(${value.length})`] : [])];
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = skeleton(v, depth + 1);
    }
    return out;
  }
  return typeof value;
}

/** Walk the object and collect paths whose key matches SIGNAL_KEY. */
function findSignals(
  value: unknown,
  path = '',
  out: Array<{ path: string; value: unknown }> = [],
): Array<{ path: string; value: unknown }> {
  if (value === null || typeof value !== 'object') return out;
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const here = path ? `${path}.${k}` : k;
    if (SIGNAL_KEY.test(k)) {
      out.push({ path: here, value: summarizeValue(v) });
    }
    if (v && typeof v === 'object') findSignals(v, here, out);
  }
  return out;
}

// Signals are keys like usage/token/model/stop_reason — never conversation
// content — so we allow longer strings here to capture model ids in full.
const SIGNAL_STR_MAX = 64;

function summarizeValue(v: unknown): unknown {
  if (typeof v === 'number' || typeof v === 'boolean' || v === null) return v;
  if (typeof v === 'string') return v.length <= SIGNAL_STR_MAX ? v : `<str:${v.length}>`;
  if (Array.isArray(v)) return `array(${v.length})`;
  if (typeof v === 'object') return `object{${Object.keys(v as object).join(',')}}`;
  return typeof v;
}

/** Mask the values of content-bearing JSON fields, preserving structure. */
function redactContent(raw: string): string {
  return raw.replace(
    /("(?:text|completion|content|thinking|input|prompt)"\s*:\s*")((?:\\.|[^"\\])*)(")/g,
    (_m, pre: string, body: string, post: string) => `${pre}<redacted:${body.length}>${post}`,
  );
}

/** Render CR/LF as visible markers so SSE event delimiters are obvious. */
function visibleFraming(raw: string): string {
  return raw.replace(/\r/g, '⟨CR⟩').replace(/\n/g, '⟨LF⟩\n');
}

function shortUrl(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname + (u.search ? '?…' : '');
  } catch {
    return url;
  }
}
