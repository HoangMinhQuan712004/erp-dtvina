import { readdirSync } from 'node:fs';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { registerSpaRoutes } from '@nocobase/app-server/spa';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import {
  PUBLIC_ASSET_CACHE_CONTROL,
  PUBLIC_ASSET_FILES,
  publicAssetCache,
} from '../../server/spa/public-asset-cache.js';

/**
 * perf-client.md S1: the unhashed files a build copies from `public/assets/` are cached for a day, not the year the
 * build gives every file under `/assets/`; Vite's hashed chunks keep their year, and nothing else changes.
 */
const appRoot = path.resolve(import.meta.dirname, '../..');
const BASE = '/main';
const IMMUTABLE = 'public, max-age=31536000, immutable';
let root: string;

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'public-asset-cache-'));
  // What a build puts in dist/client: public/ as it is, Vite's hashed chunks beside it, and the page.
  await cp(path.join(appRoot, 'public'), root, { recursive: true });
  await mkdir(path.join(root, 'assets'), { recursive: true });
  await writeFile(path.join(root, 'assets', 'index-AbC12_-9.js'), 'export {}');
  await writeFile(
    path.join(root, 'index.html'),
    '<!doctype html><title>ERP</title>',
  );
});

afterAll(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

function router(basePath: string): Hono {
  const app = new Hono();
  app.use(`${basePath}/assets/*`, publicAssetCache(basePath));
  registerSpaRoutes(app, {
    basePath,
    publicBasePath: basePath,
    indexPath: path.join(root, 'index.html'),
  });
  return app;
}

describe('cache of the unhashed public assets (perf-client.md S1)', () => {
  it('lists exactly the files of public/assets', () => {
    const files = readdirSync(path.join(appRoot, 'public', 'assets')).sort();
    expect([...PUBLIC_ASSET_FILES].sort()).toEqual(files);
  });

  it.each(['', BASE])(
    'gives each of them one day under the mount path %j',
    async (basePath) => {
      const app = router(basePath);
      for (const name of PUBLIC_ASSET_FILES) {
        const response = await app.request(`${basePath}/assets/${name}`);
        expect(response.status).toBe(200);
        expect(response.headers.get('cache-control')).toBe(
          PUBLIC_ASSET_CACHE_CONTROL,
        );
        // Same file, same type: only the cache header changed.
        expect(response.headers.get('content-type')).not.toContain('text/html');
        expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0);
      }
    },
  );

  it('keeps the year on hashed chunks, no-cache on the page, and 404 for an unknown file', async () => {
    const app = router(BASE);
    const chunk = await app.request(`${BASE}/assets/index-AbC12_-9.js`);
    expect(chunk.headers.get('cache-control')).toBe(IMMUTABLE);
    const page = await app.request(`${BASE}/settings/users`);
    expect(page.headers.get('cache-control')).toBe('no-cache');
    const missing = await app.request(`${BASE}/assets/logo-old.png`);
    expect(missing.status).toBe(404);
  });

  it('leaves a header it did not expect alone, such as the dev server answering no-cache', async () => {
    const app = new Hono();
    app.use(`${BASE}/assets/*`, publicAssetCache(BASE));
    app.get(`${BASE}/assets/*`, (context) =>
      context.body('png', 200, { 'cache-control': 'no-cache' }),
    );
    const response = await app.request(`${BASE}/assets/logo.png`);
    expect(response.headers.get('cache-control')).toBe('no-cache');
  });
});
