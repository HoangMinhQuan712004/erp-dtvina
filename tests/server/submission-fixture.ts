import { randomUUID } from 'node:crypto';

/**
 * Requests under an explicit operation key, for the receipt tests of the application's own write routes
 * (`.agents/rules/architecture.md`, section 5): the same key twice, a new key, or none at all.
 */
export const operationKey = () => `${Date.now()}.${randomUUID()}`;

interface Fetcher {
  fetch(path: string, init?: RequestInit): Promise<Response>;
}

export interface KeyedReply {
  readonly status: number;
  /** The `Idempotency-Replayed` header: `'true'` on an answer that came from the receipt. */
  readonly replayed: string | null;
  readonly body: {
    data?: unknown;
    error?: { reason: string };
  };
}

/** A JSON request under `key` (`null` sends none). */
export async function keyed(
  session: Fetcher,
  path: string,
  body: unknown,
  key: string | null,
  method = 'POST',
): Promise<KeyedReply> {
  return reply(
    await session.fetch(path, {
      method,
      headers: {
        'content-type': 'application/json',
        origin: 'http://localhost',
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  );
}

/** A multipart upload of one file under `key` (`null` sends none). */
export async function keyedUpload(
  session: Fetcher,
  path: string,
  file: File,
  key: string | null,
): Promise<KeyedReply> {
  const form = new FormData();
  form.append('file', file);
  return reply(
    await session.fetch(path, {
      method: 'POST',
      headers: {
        origin: 'http://localhost',
        ...(key ? { 'Idempotency-Key': key } : {}),
      },
      body: form,
    }),
  );
}

async function reply(response: Response): Promise<KeyedReply> {
  const text = await response.text();
  return {
    status: response.status,
    replayed: response.headers.get('idempotency-replayed'),
    body: (text ? JSON.parse(text) : {}) as KeyedReply['body'],
  };
}
