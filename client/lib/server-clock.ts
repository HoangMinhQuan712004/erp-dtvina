/**
 * The server's time, for operation keys. A key starts with a millisecond timestamp and the server refuses one more than 60 seconds
 * ahead (`OPERATION_CLOCK_SKEW`) or older than a day (`OPERATION_EXPIRED`), so a device with a wrong clock could save nothing.
 * The gap is read from the `Date` header of every API answer; `operationKey()` is the only place a key is made. The library makes its
 * own keys from the device clock (`useSubmission`), so the fetch wrapper below also puts those on server time.
 */
import { createUuid } from '@nocobase/app-client';

/** Under this the clock counts as right: the `Date` header only says whole seconds. */
const TOLERATED = 5_000;
/** An answer this long on its way says little about the clock: the server may have stamped it at either end. */
const SLOW = 10_000;
const AHEAD = 30_000;
const BEHIND = 23 * 60 * 60_000;
const REFUSED = new Set(['OPERATION_CLOCK_SKEW', 'OPERATION_EXPIRED']);
const STORE = 'erp2:operation-keys';

let offset = 0;
let sampled = false;

export const serverNow = (): number => Date.now() + offset;

export const operationKey = (): string => `${serverNow()}.${createUuid()}`;

/** Takes the gap from an answer. `sentAt` is the device time the request left. */
export function sampleClock(date: string | null, sentAt: number): void {
  const server = date ? Date.parse(date) : Number.NaN;
  if (Number.isNaN(server)) return;
  if (sampled && Date.now() - sentAt > SLOW) return;
  sampled = true;
  const gap = server + 500 - (sentAt + Date.now()) / 2;
  offset = Math.abs(gap) > TOLERATED ? Math.round(gap) : 0;
}

/** What a key became, kept as long as the library keeps the key itself: the same operation must send the same key again. */
function replaced(key: string, next?: string): string | undefined {
  try {
    const kept = JSON.parse(sessionStorage.getItem(STORE) ?? '[]') as [
      string,
      string,
    ][];
    if (next === undefined) return kept.find(([from]) => from === key)?.[1];
    const rest = kept.filter(([from]) => from !== key).slice(-199);
    sessionStorage.setItem(STORE, JSON.stringify([...rest, [key, next]]));
  } catch {
    // No session storage: the key is worked out again, the same way while the gap holds.
  }
  return next;
}

/** The key as the server will accept it. */
export function onServerTime(key: string): string {
  const kept = replaced(key);
  if (kept) return kept;
  const dot = key.indexOf('.');
  const issued = Number(key.slice(0, dot));
  const now = serverNow();
  if (!offset || !(issued > now + AHEAD || issued < now - BEHIND)) return key;
  return replaced(key, `${issued + offset}${key.slice(dot)}`) ?? key;
}

/** True when a refused key may be sent once more under a new one: nothing was written under the refused one. */
export function mayResend(reason: string, offsetWhenSent: number): boolean {
  if (reason === 'OPERATION_CLOCK_SKEW') return true;
  // "Expired" with a clock that was right all along is a real old operation whose outcome nobody knows.
  return (
    reason === 'OPERATION_EXPIRED' && Math.abs(offset - offsetWhenSent) > AHEAD
  );
}

export const clockOffset = (): number => offset;

/** What the application shows when the second attempt is refused too; set once translations are there. */
export const clockMessage: { show?: () => string } = {};

async function reasonOf(response: Response): Promise<string> {
  if (response.status !== 400) return '';
  try {
    const body = (await response.clone().json()) as {
      error?: { reason?: string };
    };
    return body.error?.reason ?? '';
  } catch {
    return '';
  }
}

export function installServerClock(): void {
  const base = window.fetch.bind(window);
  window.fetch = async (input, init) => {
    const url = new URL(
      input instanceof Request ? input.url : String(input),
      window.location.href,
    );
    if (
      url.origin !== window.location.origin ||
      !url.pathname.includes('/api/')
    )
      return base(input, init);
    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    );
    const original = headers.get('Idempotency-Key');
    const send = async (key: string | null): Promise<Response> => {
      if (key) headers.set('Idempotency-Key', key);
      const sentAt = Date.now();
      const response = await base(input, key ? { ...init, headers } : init);
      // An answer the browser kept carries the time it was first made.
      if (
        !/immutable|max-age=[1-9]/.test(
          response.headers.get('cache-control') ?? '',
        )
      )
        sampleClock(response.headers.get('date'), sentAt);
      return response;
    };
    const used = offset;
    let response = await send(original && onServerTime(original));
    if (!original || input instanceof Request) return response;
    if (!mayResend(await reasonOf(response), used)) return response;
    const next = operationKey();
    replaced(original, next);
    response = await send(next);
    if (!REFUSED.has(await reasonOf(response))) return response;
    // Still refused: the answer says what to do about it, for every screen that shows the server's words.
    const body = (await response.json()) as { error: { message?: string } };
    const message = clockMessage.show?.();
    if (message) body.error.message = message;
    return new Response(JSON.stringify(body), {
      status: response.status,
      headers: response.headers,
    });
  };
}
