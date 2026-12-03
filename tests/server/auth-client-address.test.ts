// @vitest-environment node

import { getIP } from 'better-auth/api';
import { expect, it } from 'vitest';
import { AppConfig, defaultAppConfigs } from '@nocobase/app-server/config';
import auth from '../../server/config/auth.js';

// The address a sign-in or password-reset limit is counted under comes from the forwarded header, and only a proxy
// listed in AUTH_TRUSTED_PROXIES is believed (.agents/rules/build-and-deploy.md, "Client address behind the proxy").

async function loadAuth(environment: Record<string, string>) {
  const defaults = defaultAppConfigs({ auth });
  const config = new AppConfig();
  await config.loadAll();
  config.mergeDefaults(defaults({} as never));
  config.defineSections(defaults.sections!);
  await config.loadSectionEnvironment(environment);
  expect(await config.validate()).toEqual([]);
  return config;
}

function addressOf(
  config: AppConfig,
  headers: Record<string, string>,
): string | null {
  const options = { advanced: config.get('auth.advanced') } as Parameters<
    typeof getIP
  >[1];
  return getIP(new Headers(headers), options);
}

it('trusts no proxy unless AUTH_TRUSTED_PROXIES names one', async () => {
  const config = await loadAuth({});
  expect(config.get('auth.advanced.ipAddress.trustedProxies')).toBeUndefined();
  // A single forwarded address is taken as is, a chain cannot be attributed to anyone.
  expect(addressOf(config, { 'x-forwarded-for': '203.0.113.7' })).toBe(
    '203.0.113.7',
  );
  // Outside a test the address would be null (one shared bucket); a test run falls back to localhost.
  expect(
    addressOf(config, { 'x-forwarded-for': '198.51.100.9, 172.21.0.1' }),
  ).not.toBe('198.51.100.9');
});

it('counts each person on their own behind a trusted proxy', async () => {
  const config = await loadAuth({
    AUTH_TRUSTED_PROXIES: '172.21.0.0/16, 127.0.0.1',
  });
  expect(config.get('auth.advanced.ipAddress.trustedProxies')).toEqual([
    '172.21.0.0/16',
    '127.0.0.1',
  ]);
  expect(addressOf(config, { 'x-forwarded-for': '203.0.113.7' })).toBe(
    '203.0.113.7',
  );
  expect(
    addressOf(config, { 'x-forwarded-for': '198.51.100.9, 172.21.0.1' }),
  ).toBe('198.51.100.9');
  expect(addressOf(config, { 'x-forwarded-for': '203.0.113.8' })).not.toBe(
    addressOf(config, { 'x-forwarded-for': '203.0.113.7' }),
  );
});

it('ignores an address a client puts in front of the trusted proxy chain', async () => {
  const config = await loadAuth({ AUTH_TRUSTED_PROXIES: '172.21.0.0/16' });
  // The proxy appended the real peer on the right; the left-hand value is the client's claim and is not used.
  expect(
    addressOf(config, { 'x-forwarded-for': '10.9.9.9, 198.51.100.9' }),
  ).toBe('198.51.100.9');
  // A chain made only of trusted addresses names nobody (localhost in a test run, null in production).
  expect(
    addressOf(config, { 'x-forwarded-for': '172.21.0.5, 172.21.0.1' }),
  ).not.toMatch(/^172\.21\./);
});
