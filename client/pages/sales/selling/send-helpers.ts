import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

/** The same test as the server's (`accounting-mail.ts` `isAddress`). */
export const isAddress = (value: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(value);

/** The addresses of a text: split on comma, semicolon or space, repeated ones (whatever their case) once. */
export function addressList(...texts: string[]): string[] {
  const found = new Map<string, string>();
  for (const one of texts.join(' ').split(/[\s,;]+/u))
    if (one && !found.has(one.toLowerCase())) found.set(one.toLowerCase(), one);
  return [...found.values()];
}

/** The file the customer receives, read once per `version` (a new last day prints a new one). */
export interface SentFile {
  readonly blob: Blob | undefined;
  readonly failed: boolean;
  readonly retry: () => void;
}

export function useSentFile(
  path: string | undefined,
  version: number,
): SentFile {
  const api = useApiClient();
  const [attempt, setAttempt] = useState(0);
  const key = `${path}#${version}#${attempt}`;
  const [stored, setStored] = useState<{ key: string; blob?: Blob }>();
  useEffect(() => {
    let cancelled = false;
    if (path === undefined) return undefined;
    void (async () => {
      try {
        const blob = await new Response(await api.stream({ path })).blob();
        if (!cancelled) setStored({ key, blob });
      } catch {
        if (!cancelled) setStored({ key });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, path, key]);
  const current = stored?.key === key ? stored : undefined;
  return {
    blob: current?.blob,
    failed: current !== undefined && !current.blob,
    retry: () => setAttempt((n) => n + 1),
  };
}

export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
