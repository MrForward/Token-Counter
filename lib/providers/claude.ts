import type { CaptureContext, ProviderAdapter, RawUsageReading } from '../types';
import { estimateTokens } from '../estimate';
import { readSseStream } from '../sse';

// The ONE Claude-specific file (CLAUDE.md invariant 1; ESOD §6). Adding another
// provider means another file like this — core never changes.
//
// Spike 0 findings this encodes:
//   - endpoint: POST .../chat_conversations/<id>/completion
//   - request body JSON: { prompt: <user text>, model: <id>, ... }
//   - response: SSE; assistant text in content_block_delta(text_delta);
//     model in message_start.message.model; NO usage/token integers.
// => estimate capture: tokenize observed text.

const COMPLETION_RE = /\/chat_conversations\/[^/]+\/completion(?:$|\?)/;

interface CompletionRequest {
  prompt?: unknown;
  model?: unknown;
}

interface SseData {
  type?: string;
  message?: { model?: unknown };
  delta?: { type?: string; text?: unknown };
}

export const claudeAdapter: ProviderAdapter = {
  id: 'claude',
  capabilities: { native: false, estimate: true },

  matches(url, init) {
    if (!COMPLETION_RE.test(url)) return false;
    // When init is provided, restrict to POST; URL shape alone is enough otherwise.
    if (!init) return true;
    return (init.method ?? 'GET').toUpperCase() === 'POST';
  },

  async extract(ctx: CaptureContext): Promise<RawUsageReading | null> {
    // Input: the new user turn from the request body. The consumer endpoint
    // sends only this turn (history/system prompt live server-side), so input is
    // a consistent undercount by design (ESOD §4.4).
    let model = 'unknown';
    let inputText = '';
    if (ctx.requestBody) {
      try {
        const body = JSON.parse(ctx.requestBody) as CompletionRequest;
        if (typeof body.prompt === 'string') inputText = body.prompt;
        if (typeof body.model === 'string') model = body.model;
      } catch {
        // malformed/non-JSON body — fall back to output-only estimation
      }
    }

    // Output: tokenize the assistant's visible text only. Extended-thinking
    // deltas are deliberately excluded (PRD/ESOD §4.4), keeping coverage
    // consistent across users. Counts only — text is discarded immediately.
    let outputText = '';
    if (ctx.stream) {
      await readSseStream(ctx.stream, (e) => {
        let parsed: SseData;
        try {
          parsed = JSON.parse(e.data) as SseData;
        } catch {
          return;
        }
        const type = parsed.type ?? e.event;
        if (type === 'message_start') {
          const m = parsed.message?.model;
          if (typeof m === 'string' && m.length > 0) model = m;
        } else if (
          type === 'content_block_delta' &&
          parsed.delta?.type === 'text_delta' &&
          typeof parsed.delta.text === 'string'
        ) {
          outputText += parsed.delta.text;
        }
      });
    }

    const inputTokens = estimateTokens(inputText);
    const outputTokens = estimateTokens(outputText);
    // Nothing observed (e.g. a non-completion match or empty stream) → skip.
    if (inputTokens === 0 && outputTokens === 0) return null;

    return { model, inputTokens, outputTokens, source: 'estimate' };
  },
};
