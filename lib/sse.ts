// Provider-agnostic SSE stream reader. claude.ai frames events as
// `event: <name>\r\ndata: <json>\r\n\r\n`, so we normalize CRLF→LF and split on
// the blank line. Used by adapters to walk a cloned response stream inline,
// never buffering the whole body (ESOD §4.2).

export interface SseEvent {
  event: string;
  data: string;
}

export function parseSseBlock(block: string): SseEvent | null {
  let event = 'message';
  const dataLines: string[] = [];
  for (const raw of block.split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (line.startsWith(':')) continue; // comment / heartbeat
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
  }
  return dataLines.length ? { event, data: dataLines.join('\n') } : null;
}

/** Read a stream to completion, invoking `onEvent` for each parsed SSE event. */
export async function readSseStream(
  stream: ReadableStream<Uint8Array>,
  onEvent: (e: SseEvent) => void,
): Promise<void> {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, '\n');
      let sep: number;
      while ((sep = buffer.indexOf('\n\n')) !== -1) {
        const e = parseSseBlock(buffer.slice(0, sep));
        if (e) onEvent(e);
        buffer = buffer.slice(sep + 2);
      }
    }
    const tail = parseSseBlock(buffer);
    if (tail) onEvent(tail);
  } finally {
    reader.releaseLock();
  }
}
