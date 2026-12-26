/**
 * Sends errors raised in the browser to `POST /api/clientErrors` (docs/design/logging.md, "Lỗi trên trình duyệt").
 *
 * What it sends: the kind, the error's name, message and stack, the page path without its query string or hash, and the
 * application version. Never field values or what the user typed. Each distinct error goes once per browser session,
 * and at most `MAX_REPORTS_PER_PAGE` per page load, so a render loop cannot flood the server. A report that fails to
 * send is dropped: reporting must never raise another error.
 */
export const MAX_REPORTS_PER_PAGE = 20;
const SESSION_KEY = 'erp2.clientErrors.sent';

export interface ClientErrorReport {
  readonly kind: 'error' | 'unhandledrejection' | 'render';
  readonly message: string;
  readonly name?: string;
  readonly stack?: string;
  readonly source?: string;
  readonly page: string;
  readonly appVersion?: string;
  readonly fingerprint: string;
}

export interface ErrorReporterOptions {
  readonly send: (report: ClientErrorReport) => Promise<unknown>;
  readonly appVersion?: string;
  readonly target?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  readonly location?: Pick<Location, 'pathname'>;
  readonly storage?: Pick<Storage, 'getItem' | 'setItem'>;
}

export interface ErrorReporter {
  report(
    kind: ClientErrorReport['kind'],
    error: unknown,
    source?: string,
  ): void;
  uninstall(): void;
}

function clip(value: string | undefined, max: number): string | undefined {
  return value === undefined ? undefined : value.slice(0, max);
}

/** A short stable hash (FNV-1a), enough to tell one error from another within a session. */
export function fingerprintOf(parts: readonly (string | undefined)[]): string {
  let hash = 0x811c9dc5;
  for (const char of parts.join('\u0000')) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function describeError(error: unknown): {
  name?: string;
  message: string;
  stack?: string;
} {
  if (error instanceof Error)
    return {
      name: error.name,
      message: error.message || error.name,
      stack: error.stack,
    };
  if (typeof error === 'string') return { message: error };
  try {
    return { message: JSON.stringify(error) ?? String(error) };
  } catch {
    return { message: String(error) };
  }
}

export function installErrorReporter(
  options: ErrorReporterOptions,
): ErrorReporter {
  const target = options.target ?? window;
  const place = options.location ?? window.location;
  const storage = options.storage ?? safeSessionStorage();
  const sent = new Set<string>(readSent(storage));
  let count = 0;

  const report: ErrorReporter['report'] = (kind, error, source) => {
    try {
      if (count >= MAX_REPORTS_PER_PAGE) return;
      const { name, message, stack } = describeError(error);
      // Not a fault: the browser says a size observer will be told again in the next frame. It came with almost every
      // record opened, one POST each with its own page address (.agents/rules/performance.md).
      if (message.startsWith('ResizeObserver loop')) return;
      const firstFrame = stack
        ?.split('\n')
        .find((line) => line.trim().startsWith('at '));
      const fingerprint = fingerprintOf([
        kind,
        name,
        message,
        firstFrame ?? source,
      ]);
      if (sent.has(fingerprint)) return;
      sent.add(fingerprint);
      count += 1;
      writeSent(storage, sent);
      void options
        .send({
          kind,
          message: clip(message, 2000) ?? '',
          name: clip(name, 200),
          stack: clip(stack, 8000),
          source: clip(source, 500),
          page: clip(place.pathname, 500) ?? '/',
          appVersion: clip(options.appVersion, 100),
          fingerprint,
        })
        .catch(() => undefined);
    } catch {
      // Reporting never raises an error of its own.
    }
  };

  const onError = (event: Event) => {
    const errorEvent = event as ErrorEvent;
    const location = errorEvent.filename
      ? `${errorEvent.filename.split(/[?#]/u)[0]}:${errorEvent.lineno}:${errorEvent.colno}`
      : undefined;
    report('error', errorEvent.error ?? errorEvent.message, location);
  };
  const onRejection = (event: Event) =>
    report('unhandledrejection', (event as PromiseRejectionEvent).reason);
  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);
  return {
    report,
    uninstall: () => {
      target.removeEventListener('error', onError);
      target.removeEventListener('unhandledrejection', onRejection);
    },
  };
}

function safeSessionStorage():
  Pick<Storage, 'getItem' | 'setItem'> | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

function readSent(storage: Pick<Storage, 'getItem'> | undefined): string[] {
  try {
    const value: unknown = JSON.parse(storage?.getItem(SESSION_KEY) ?? '[]');
    return Array.isArray(value)
      ? value.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

function writeSent(
  storage: Pick<Storage, 'setItem'> | undefined,
  sent: Set<string>,
): void {
  try {
    storage?.setItem(SESSION_KEY, JSON.stringify([...sent].slice(-200)));
  } catch {
    // A full or blocked storage only means an error may be reported again after a reload.
  }
}
