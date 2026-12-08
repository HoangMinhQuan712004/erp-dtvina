// @vitest-environment node
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { fileURLToPath } from 'node:url';

import { resolveStandaloneAppRuntime } from '@nocobase/app-server/node';
import { createAppTest } from '@nocobase/app-testing/server';
import {
  DEFAULT_ADMIN_CREDENTIALS,
  signIn,
} from '@nocobase/app-plugin-authentication/testing';
import { expect } from 'vitest';

import manifest from '../../package.json' with { type: 'json' };
import appRuntime from '../../server/runtime.ts';
import { createStandaloneServer } from '../../server/standalone.js';

// The runner and the application's command line are packed as universal tarballs by the build (cli/plugins.ts) and served
// from `agents.dist.dir` (server/config/agents.ts). This test stands a directory of the same shape in for the build's
// output, so no tarball is needed: only files a manifest lists are served.
const root = await mkdtemp(path.join(tmpdir(), 'erp2-runner-dist-'));
const cli = manifest.nocobase.cli.bin;
const products = [cli, 'nocobase-runner'];
for (const product of products) {
  const version = '1.0.0';
  const dir = path.join(root, 'stable', product);
  await mkdir(path.join(dir, version), { recursive: true });
  const file = `${version}/${product}-v${version}-universal.tar.gz`;
  const bytes = Buffer.from(`not a real tarball of ${product}`);
  await writeFile(path.join(dir, file), bytes);
  await writeFile(
    path.join(dir, 'manifest.json'),
    JSON.stringify({
      schema: 1,
      product,
      bin: product,
      versions: {
        [version]: {
          builtAt: '2026-12-08T00:00:00.000Z',
          node: 'system',
          targets: {
            universal: {
              file,
              sha256: createHash('sha256').update(bytes).digest('hex'),
              size: bytes.length,
            },
          },
        },
      },
    }),
  );
}

const test = createAppTest({
  createServer: createStandaloneServer,
  config: {
    app: { publicOrigin: 'http://localhost' },
    auth: { secret: 'test-auth-secret-at-least-32-characters' },
    agents: { dist: { dir: root, channel: 'stable' } },
  },
});

test('the application configuration (not only the test override) names the command line erp2 and points at dist/runners', async () => {
  const runtime = await resolveStandaloneAppRuntime(appRuntime, {
    rootDir: fileURLToPath(new URL('../..', import.meta.url)),
    env: { AUTH_SECRET: 'test-auth-secret-at-least-32-characters' },
  });
  const agents = runtime.config.get<{
    cli: { name: string };
    dist: { dir: string; channel: string };
  }>('agents');
  expect(agents.cli.name).toBe('erp2');
  expect(agents.dist).toEqual({ dir: 'dist/runners', channel: 'stable' });
});

test('the application names its own command line erp2, not nocobase', () => {
  expect(cli).toBe('erp2');
  expect(manifest.nocobase.cli.auth.clientId).toBe('erp2-cli');
});

test('the manifest lists the command line and the runner, and a Linux machine is offered the universal tarball of each', async ({
  testApp,
}) => {
  const admin = await signIn(testApp, DEFAULT_ADMIN_CREDENTIALS);
  const reply = await admin.fetch('/agents/dist/manifest');
  expect(reply.status).toBe(200);
  const body = JSON.stringify(await reply.json());
  for (const product of products) expect(body).toContain(product);

  for (const product of products) {
    const resolved = await admin.fetch(
      `/agents/dist/products/${product}/targets/linux-x64?format=env`,
    );
    expect(resolved.status).toBe(200);
    expect(await resolved.text()).toContain('universal=true');
  }

  // Signed out nobody learns what is served.
  const anonymous = await testApp.fetch(
    new Request(
      `http://localhost${testApp.publicBasePath}/api/agents/dist/manifest`,
    ),
  );
  expect([401, 403]).toContain(anonymous.status);
});
