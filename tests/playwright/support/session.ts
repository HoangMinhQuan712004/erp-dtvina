import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { BrowserContext } from '@playwright/test';

/**
 * One sign-in for many tests (a sign-in is rate limited: after a handful in a short time the server answers 429, and a
 * test run signs in once per test). The cookies of the first sign-in are kept in a file for ten minutes and given to
 * every later context; they are checked once against the session endpoint, and a refused or expired session signs in again.
 */
const KEEP_MS = 10 * 60 * 1000;

export async function signIn(
  context: BrowserContext,
  baseUrl: string,
  username: string,
  password: string,
): Promise<void> {
  const origin = new URL(baseUrl).origin;
  const file = join(
    tmpdir(),
    `erp2-e2e-session-${createHash('sha1').update(`${baseUrl}\u0000${username}`).digest('hex').slice(0, 12)}.json`,
  );
  if (existsSync(file)) {
    try {
      const saved = JSON.parse(readFileSync(file, 'utf8')) as {
        at: number;
        cookies: Parameters<BrowserContext['addCookies']>[0];
      };
      if (Date.now() - saved.at < KEEP_MS) {
        await context.addCookies(saved.cookies);
        const check = await context.request.get(
          `${baseUrl}/api/auth/get-session`,
          {
            headers: { origin },
          },
        );
        const body = (await check.text()).trim();
        if (check.ok() && body !== '' && body !== 'null') return;
        await context.clearCookies();
      }
    } catch {
      // An unreadable file is a missing one: sign in below.
    }
  }
  const response = await context.request.post(
    `${baseUrl}/api/auth/sign-in/username`,
    { data: { username, password }, headers: { origin } },
  );
  if (response.status() !== 200)
    throw new Error(`Sign-in answered ${response.status()}`);
  writeFileSync(
    file,
    JSON.stringify({ at: Date.now(), cookies: await context.cookies() }),
    { mode: 0o600 },
  );
}
