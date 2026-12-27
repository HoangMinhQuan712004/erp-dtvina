/**
 * Application change (.agents/rules/performance.md, "Opening a record in one round"): the read of a record's page
 * (`GET documents/:type/records/:id/page`) also brings the answers of the reads the screen is about to make (`reads`,
 * each made by the server through its own route, so each with its own permission). This wraps the api client once:
 * those reads are answered from what arrived, without a request. A record seen before in this session is shown at once
 * from what was kept while it is read again. Any write (a request that is not a GET) drops everything, so a number from
 * before the person's own action is never shown.
 *
 * The same wrapper shares a read that is already on its way with whoever asks for the same thing meanwhile.
 */

import { dataChangeEpoch } from '#hooks/use-data-changes';

interface Options {
  readonly path?: string;
  readonly method?: string;
  readonly query?: Readonly<Record<string, unknown>>;
  readonly headers?: Readonly<Record<string, string>>;
  readonly json?: unknown;
  readonly signal?: AbortSignal;
}

type Request = (options: Options) => Promise<unknown>;

interface Read {
  readonly path: string;
  /** Present for a `POST` that only computes, answered for this body alone. */
  readonly json?: unknown;
  readonly body: unknown;
}

interface PageAnswer {
  readonly data: { readonly record?: { readonly status?: unknown } };
  readonly reads?: readonly Read[];
}

/** How long what arrived with a page answers the screen's own reads; a later read asks the server again. */
const FRESH_MS = 8_000;
/** Records kept to be shown again at once. */
const KEPT = 30;
const PAGE = /^documents\/[^/?]+\/records\/[^/?]+\/page$/u;
/** A `POST` that only computes: it writes nothing, so it drops nothing. */
const READING_POST =
  /(^|\/)(route\/preview|workImpact|deliveryContext|clientErrors|i18n\/locale)$/u;
/**
 * Reads of one record that always come with its page (`server/record-page/open-reads.ts`): asked while the page is on
 * its way, they wait for it instead of being made twice.
 */
const WITH_PAGE =
  /^(?:work\/route\/[^/]+\/|manufacturing\/workOrders\/|sales\/orders\/|stock\/delays\/salesOrders\/|purchasing\/invoices\/(?=[^/?]+\/goods$))([^/?]+)(?:\/(?:overview|viewFigures|goods)|\?v=0)?/u;

/** The statuses whose form is typed into: nothing old is put in its boxes. */
const TYPED_IN = new Set(['draft', 'returned']);

const fresh = new Map<string, { body: unknown; at: number; epoch: number }>();
const kept = new Map<string, PageAnswer>();
const pages = new Map<
  string,
  { readonly answer: Promise<unknown>; readonly epoch: number }
>();
const pending = new Map<
  string,
  { readonly stale: unknown; readonly done: Promise<unknown> }
>();
let generation = 0;

/** Plain reads on their way, shared by everyone who asks for the same thing meanwhile. */
const flights = new Map<
  string,
  { readonly answer: Promise<unknown>; readonly epoch: number }
>();

export function readKey(
  path: string,
  query?: Readonly<Record<string, unknown>>,
): string {
  const [bare = '', search = ''] = path.replace(/^\/+/u, '').split('?');
  const params = new URLSearchParams(search);
  for (const [name, value] of Object.entries(query ?? {}))
    if (value !== undefined && value !== null && value !== '')
      params.append(
        name,
        typeof value === 'string' ? value : JSON.stringify(value),
      );
  params.sort();
  const rest = params.toString();
  const plain = decodeURIComponent(bare);
  return rest ? `${plain}?${rest}` : plain;
}

const postKey = (key: string, json: unknown): string =>
  `POST ${key} ${JSON.stringify(json)}`;

const entryKey = (read: Read): string =>
  read.json === undefined
    ? readKey(read.path)
    : postKey(readKey(read.path), read.json);

/** A record's page asked for before its screen's code has loaded; the screen takes this answer instead of asking again. */
let early:
  | { key: string; answer: Promise<unknown>; epoch: number; at: number }
  | undefined;

/** A shared answer for one caller, who may still give up on it alone. */
function forCaller(
  answer: Promise<unknown>,
  signal: AbortSignal | undefined,
): Promise<unknown> {
  if (!signal) return answer;
  return new Promise((resolve, reject) => {
    const stop = (): void =>
      reject(new DOMException('The read was given up.', 'AbortError'));
    if (signal.aborted) return stop();
    signal.addEventListener('abort', stop, { once: true });
    answer.then(resolve, reject);
  });
}

/** Only a plain read is shared: one with headers or a body of its own is somebody's own request. */
const PLAIN = new Set(['path', 'method', 'query', 'signal']);

function readShared(
  original: Request,
  key: string,
  options: Options,
): Promise<unknown> {
  if (Object.keys(options).some((name) => !PLAIN.has(name)))
    return original(options);
  const running = flights.get(key);
  if (running && running.epoch === dataChangeEpoch())
    return forCaller(running.answer, options.signal);
  const answer = original({ ...options, signal: undefined });
  const flight = { answer, epoch: dataChangeEpoch() };
  flights.set(key, flight);
  const over = (): void => {
    if (flights.get(key) === flight) flights.delete(key);
  };
  answer.then(over, over);
  return forCaller(answer, options.signal);
}

/** Counts the writes of this person: what was read before one of them is not shown again as it was. */
export function writesSoFar(): number {
  return generation;
}

export function clearReadAhead(): void {
  early = undefined;
  generation += 1;
  fresh.clear();
  kept.clear();
  pages.clear();
  pending.clear();
  flights.clear();
}

function freshBody(key: string): unknown {
  const entry = fresh.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.at > FRESH_MS || entry.epoch !== dataChangeEpoch()) {
    fresh.delete(key);
    return undefined;
  }
  return entry.body;
}

/**
 * What can be put on the screen for this path without waiting: what arrived with a page just now, or, while a record
 * seen before is read again, what was kept of it. `current` says the first of the two.
 */
export function peekRead<T>(
  path: string,
  /** The body of a `POST` that only computes, as the screen sends it. */
  json?: unknown,
): { readonly data: T; readonly current: boolean } | undefined {
  const key = json === undefined ? readKey(path) : postKey(readKey(path), json);
  const now = freshBody(key);
  if (now !== undefined) return { data: now as T, current: true };
  if (PAGE.test(key)) {
    const answer = kept.get(key);
    return answer && !TYPED_IN.has(String(answer.data.record?.status))
      ? { data: answer as T, current: false }
      : undefined;
  }
  const waiting = pending.get(key);
  return waiting?.stale !== undefined
    ? { data: waiting.stale as T, current: false }
    : undefined;
}

function readPage(
  original: Request,
  key: string,
  options: Options,
): Promise<unknown> {
  const running = pages.get(key);
  if (running && running.epoch === dataChangeEpoch()) return running.answer;
  const before = kept.get(key);
  const started = generation;
  const epoch = dataChangeEpoch();
  const done = original({
    ...options,
    // Kept for every view that joins, so one view leaving does not take it from the others.
    signal: undefined,
    headers: { ...options.headers, 'x-with-reads': '1' },
  });
  const settled = done.then(
    (answer) => {
      if (started !== generation) return;
      const page = answer as PageAnswer;
      const now = Date.now();
      for (const read of page.reads ?? [])
        fresh.set(entryKey(read), {
          body: read.body,
          at: now,
          epoch,
        });
      fresh.set(key, { body: answer, at: now, epoch });
      kept.delete(key);
      kept.set(key, page);
      if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
    },
    () => undefined,
  );
  const typed = TYPED_IN.has(String(before?.data.record?.status));
  const waiting: string[] = [];
  for (const read of before?.reads ?? []) {
    const path = entryKey(read);
    pending.set(path, {
      stale: typed ? undefined : read.body,
      done: settled,
    });
    waiting.push(path);
  }
  const answer = settled.then(() => done);
  pages.set(key, { answer, epoch });
  void settled.then(() => {
    if (pages.get(key)?.answer === answer) pages.delete(key);
    for (const path of waiting)
      if (pending.get(path)?.done === settled) pending.delete(path);
  });
  return answer;
}

/**
 * Starts the read of a record's page as soon as its address is opened, beside the download of the screen's code, so the
 * record is not asked for after it.
 */
export function prefetchRecordPage(
  api: { request: unknown },
  path: string,
): Promise<unknown> {
  const key = readKey(path);
  if (early?.key === key && Date.now() - early.at < FRESH_MS)
    return early.answer.catch(() => undefined);
  const answer = (api.request as Request)({ path });
  early = { key, answer, epoch: dataChangeEpoch(), at: Date.now() };
  return answer.catch(() => undefined);
}

export function installReadAhead(api: { request: unknown }): void {
  const original = (api.request as Request).bind(api);
  const request: Request = (options) => {
    const method = (options.method ?? 'GET').toUpperCase();
    const key = readKey(options.path ?? '', options.query);
    if (method === 'POST' && READING_POST.test(key)) {
      const asked = postKey(key, options.json);
      const now = freshBody(asked);
      if (now !== undefined) return Promise.resolve(now);
      const waiting = pending.get(asked);
      return waiting
        ? waiting.done.then(() => freshBody(asked) ?? original(options))
        : original(options);
    }
    if (method !== 'GET') {
      if (
        method === 'HEAD' ||
        // A person's column widths change no record.
        key.startsWith('me/tableSettings/')
      )
        return original(options);
      clearReadAhead();
      // Again when it is done: a read that ran beside the write may have the numbers from before it.
      return original(options).finally(clearReadAhead);
    }
    if (PAGE.test(key)) {
      // The page itself is always asked of the server; only a read already on its way is shared.
      const ahead = early?.key === key ? early : undefined;
      if (ahead) {
        early = undefined;
        if (
          ahead.epoch === dataChangeEpoch() &&
          Date.now() - ahead.at < FRESH_MS
        )
          return ahead.answer;
      }
      return readPage(original, key, options);
    }
    const now = freshBody(key);
    if (now !== undefined) return Promise.resolve(now);
    const waiting = pending.get(key);
    if (waiting)
      return waiting.done.then(() => freshBody(key) ?? original(options));
    const id = WITH_PAGE.exec(key)?.[1];
    if (id)
      for (const [page, running] of pages)
        if (page.endsWith(`/records/${id}/page`))
          return running.answer
            .catch(() => undefined)
            .then(() => freshBody(key) ?? original(options));
    return readShared(original, key, options);
  };
  api.request = request;
}
