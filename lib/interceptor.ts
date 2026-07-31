import type { CaptureContext } from './types';

// Provider-agnostic network interception (CLAUDE.md invariant 5; ESOD §4.2).
//
// Runs in the page's MAIN world so it can wrap the page's own fetch/XHR. For
// each observed response it hands the consumer a *clone* of the body — the page
// always receives the original Response untouched, so url/headers/type/streaming
// behaviour are preserved and the chat UI is never stalled (ESOD TQ2). The
// consumer is responsible for reading or cancelling `ctx.stream`.
//
// We only clone bodies whose content-type is JSON or an event-stream. That's a
// generic HTTP filter, not provider knowledge — it keeps the seam clean while
// avoiding needless clones of asset/binary fetches.

export type Observer = (ctx: CaptureContext) => void;
export type RequestFilter = (url: string, method: string) => boolean;

const INSTALLED_FLAG = '__tokenburn_interceptor__';

function isInspectable(contentType: string | null): boolean {
  if (!contentType) return false;
  return contentType.includes('json') || contentType.includes('event-stream');
}

export function installNetworkInterceptor(
  observe: Observer,
  shouldInspect: RequestFilter = () => true,
): void {
  const w = window as unknown as Record<string, unknown>;
  if (w[INSTALLED_FLAG]) return; // idempotent — survive double injection
  w[INSTALLED_FLAG] = true;

  patchFetch(observe, shouldInspect);
  patchXhr(observe, shouldInspect);
}

function patchFetch(observe: Observer, shouldInspect: RequestFilter): void {
  const original = window.fetch;

  window.fetch = async function (
    this: unknown,
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> {
    const response = await original.call(this, input as RequestInfo, init);
    try {
      const url = requestUrl(input);
      const method = requestMethod(input, init);
      if (!shouldInspect(url, method)) return response;
      const contentType = response.headers.get('content-type');
      if (response.body && isInspectable(contentType)) {
        // clone() before anyone reads the body; the page keeps the original.
        const clone = response.clone();
        observe({
          url,
          method,
          contentType,
          requestBody: typeof init?.body === 'string' ? init.body : undefined,
          stream: clone.body,
        });
      }
    } catch (err) {
      console.error('[TokenBurn] fetch interceptor error', err);
    }
    return response;
  };
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  if (input instanceof Request) return input.url;
  return String(input);
}

function requestMethod(input: RequestInfo | URL, init?: RequestInit): string {
  const m = init?.method ?? (input instanceof Request ? input.method : 'GET');
  return m.toUpperCase();
}

// XHR is secondary — claude.ai streams over fetch — but some traffic may use it.
// We expose the final responseText (when JSON/event-stream) as a one-shot stream.
function patchXhr(observe: Observer, shouldInspect: RequestFilter): void {
  const OrigXHR = window.XMLHttpRequest;
  const openOrig = OrigXHR.prototype.open;
  const sendOrig = OrigXHR.prototype.send;

  type Tracked = { _tbUrl?: string; _tbMethod?: string; _tbBody?: string };

  OrigXHR.prototype.open = function (
    this: XMLHttpRequest & Tracked,
    method: string,
    url: string | URL,
    ...rest: unknown[]
  ) {
    this._tbMethod = method.toUpperCase();
    this._tbUrl = typeof url === 'string' ? url : url.href;
    // @ts-expect-error variadic passthrough to native open
    return openOrig.call(this, method, url, ...rest);
  };

  OrigXHR.prototype.send = function (
    this: XMLHttpRequest & Tracked,
    body?: Document | XMLHttpRequestBodyInit | null,
  ) {
    if (typeof body === 'string') this._tbBody = body;
    this.addEventListener('load', () => {
      try {
        const url = this._tbUrl ?? '';
        const method = this._tbMethod ?? 'GET';
        if (!shouldInspect(url, method)) return;
        const contentType = this.getResponseHeader('content-type');
        if (!isInspectable(contentType)) return;
        const text = this.responseType === '' || this.responseType === 'text' ? this.responseText : '';
        if (!text) return;
        observe({
          url,
          method,
          contentType,
          requestBody: this._tbBody,
          stream: stringToStream(text),
        });
      } catch (err) {
        console.error('[TokenBurn] xhr interceptor error', err);
      }
    });
    return sendOrig.call(this, body);
  };
}

function stringToStream(text: string): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
}
