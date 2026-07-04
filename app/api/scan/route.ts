import type { ScanProgressEvent, ScanRequest } from '@/lib/types';
import { scanWebsite } from '@/scanner';

export const runtime = 'nodejs';
export const maxDuration = 300;

function isScanRequest(value: unknown): value is ScanRequest {
  return Boolean(
    value &&
    typeof value === 'object' &&
    'url' in value &&
    typeof value.url === 'string' &&
    value.url.trim(),
  );
}

async function readRequest(request: Request): Promise<ScanRequest> {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    throw new Error('Request body must be valid JSON.');
  }
  if (!isScanRequest(body)) throw new Error('Request body must include a non-empty url string.');
  return body;
}

function scannerOptions(body: ScanRequest, signal: AbortSignal) {
  return {
    maxPages: body.options?.maxPages,
    scanDepth: body.options?.scanDepth,
    emulateMobile: body.options?.emulateMobile,
    emulateDesktop: body.options?.emulateDesktop,
    enableAi: body.options?.enableAi,
    aiProvider: body.options?.aiProvider,
    apiKey: body.options?.apiKey,
    signal,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'The scan failed unexpectedly.';
}

function streamScan(request: Request, body: ScanRequest): Response {
  const encoder = new TextEncoder();
  let closed = false;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: ScanProgressEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          closed = true;
        }
      };

      try {
        const result = await scanWebsite(body.url, {
          ...scannerOptions(body, request.signal),
          onProgress: (stageId, status, detail) => send({
            type: 'stage',
            stageId,
            status,
            detail,
          }),
        });
        send({ type: 'complete', result, report: result.report });
      } catch (error) {
        send({ type: 'error', error: errorMessage(error) });
      } finally {
        if (!closed) controller.close();
      }
    },
    cancel() {
      closed = true;
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

export async function POST(request: Request) {
  let body: ScanRequest;
  try {
    body = await readRequest(request);
  } catch (error) {
    return Response.json({ error: errorMessage(error) }, { status: 400 });
  }

  if (request.headers.get('accept')?.includes('text/event-stream')) {
    return streamScan(request, body);
  }

  try {
    const result = await scanWebsite(body.url, scannerOptions(body, request.signal));
    return Response.json(result);
  } catch (error) {
    const message = errorMessage(error);
    const isInputError = /valid|URL|public internet address/i.test(message);
    return Response.json({ error: message }, { status: isInputError ? 400 : 502 });
  }
}
