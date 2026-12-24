import { useAuthentication } from '@nocobase/app-plugin-authentication/client';
import { useAuthenticationErrorResolver } from '@nocobase/app-plugin-authentication/client/actions';
import { useCallback, useEffect, useState } from 'react';

import { dropEarlyReads } from '../../lib/early-reads.js';

import { rememberIdentifier } from './remembered-user.js';

export type LoginPhase = 'idle' | 'pending' | 'entering';

export interface LoginFailure {
  /** The plugin's localized message for the failure (never the server's English text). */
  readonly message: string;
  readonly status?: number;
  /** When a 429 may be retried, as a wall-clock time; absent when the server did not say. */
  readonly retryAt?: number;
}

export interface LoginValues {
  readonly identifier: string;
  readonly password: string;
  /** The "keep me signed in" box. Off: Better Auth issues a browser-session cookie that ends with the browser. */
  readonly remember?: boolean;
}

/**
 * Loads the home page's code while the session is being confirmed. The home page is where nearly everyone lands, so
 * its chunk is ready by the time the guest route redirects. Never rejects: a failed preload only means the router
 * fetches it itself.
 */
export function preloadHome(): Promise<unknown> {
  return import('../home/index.js').catch(() => undefined);
}

function numberOf(value: string | null | undefined): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  return Number.isFinite(seconds) && seconds > 0
    ? Math.ceil(seconds)
    : undefined;
}

/**
 * The sign-in call of `usePasswordLogin`, with two differences the page needs: it reads Better Auth's `X-Retry-After`
 * header on a 429 so the page can say how long to wait, and it holds the `entering` phase until the home page's code
 * is loaded and the session is confirmed, so the guest route does not redirect before the page has shown the tick.
 *
 * Application change: the plugin's hook returns neither the status nor the headers. Sign-in itself is unchanged: the
 * same Better Auth `signIn.email` / `signIn.username` calls, the same `refresh()`.
 */
export function useLoginFlow(): {
  readonly phase: LoginPhase;
  readonly failure: LoginFailure | undefined;
  readonly userName: string | undefined;
  readonly submit: (values: LoginValues) => Promise<void>;
  readonly reset: () => void;
} {
  const { client, refresh } = useAuthentication();
  const resolveError = useAuthenticationErrorResolver();
  const [phase, setPhase] = useState<LoginPhase>('idle');
  const [failure, setFailure] = useState<LoginFailure | undefined>();
  const [userName, setUserName] = useState<string | undefined>();

  const reset = useCallback(() => setFailure(undefined), []);

  // Nobody is signed in while this page shows: what index.html asked for early was refused.
  useEffect(() => dropEarlyReads(), []);

  const submit = useCallback(
    async ({
      identifier,
      password,
      remember = true,
    }: LoginValues): Promise<void> => {
      setPhase('pending');
      setFailure(undefined);
      let status: number | undefined;
      let retryAfter: number | undefined;
      const options = {
        throw: true as const,
        onError: (context: { readonly response: Response }) => {
          status = context.response.status;
          // Better Auth's own limiter sends `X-Retry-After`; the application's (`api.rateLimit`) sends `Retry-After`.
          retryAfter = numberOf(
            context.response.headers.get('X-Retry-After') ??
              context.response.headers.get('Retry-After'),
          );
        },
      };
      try {
        const result = identifier.includes('@')
          ? await client.signIn.email(
              { email: identifier, password, rememberMe: remember },
              options,
            )
          : await client.signIn.username(
              { username: identifier, password, rememberMe: remember },
              options,
            );
        const name = (result as { user?: { name?: unknown } } | undefined)?.user
          ?.name;
        if (typeof name === 'string' && name.trim()) setUserName(name.trim());
      } catch (error) {
        setPhase('idle');
        setFailure({
          message: resolveError(error)?.message ?? '',
          ...(status === undefined ? {} : { status }),
          ...(status === 429 && retryAfter !== undefined
            ? { retryAt: Date.now() + retryAfter * 1000 }
            : {}),
        });
        return;
      }
      rememberIdentifier(identifier);
      setPhase('entering');
      try {
        // The code and the session arrive together; the tick runs meanwhile and is never waited for.
        await preloadHome();
        await refresh();
      } catch {
        setPhase('idle');
      }
    },
    [client, refresh, resolveError],
  );

  return { phase, failure, userName, submit, reset };
}
