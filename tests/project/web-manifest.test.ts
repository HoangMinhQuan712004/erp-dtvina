import { existsSync, readFileSync } from 'node:fs';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { registerSpaRoutes } from '@nocobase/app-server/spa';
import { Hono } from 'hono';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * The web manifest that makes the application installable on a phone's home screen (docs/design/platform.md). A build
 * is served by `registerSpaRoutes`, which sends files only under `<base>/assets/` and answers every other path under
 * the mount with `index.html`; a manifest at the root of `public/` would come back as HTML and installation would fail.
 */
const appRoot = path.resolve(import.meta.dirname, '../..');
const html = readFileSync(path.join(appRoot, 'index.html'), 'utf8');

function manifestHref(): string {
  const match = /<link\s+rel="manifest"\s+href="([^"]+)"/u.exec(html);
  if (!match) throw new Error('index.html declares no manifest.');
  return match[1];
}

const BASE = '/main';
let root: string;

beforeAll(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'web-manifest-'));
  // What a build puts in dist/client: public/ copied as it is, and index.html with Vite's relative base.
  await cp(path.join(appRoot, 'public'), root, { recursive: true });
  await writeFile(
    path.join(root, 'index.html'),
    html.replace(/(\s(?:src|href|content)=")\//gu, '$1./'),
  );
});

afterAll(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

describe('the web manifest', () => {
  it('lives under /assets/, the only path a build serves as files', () => {
    const href = manifestHref();
    expect(href).toMatch(/^\/assets\/[^/]+$/u);
    expect(existsSync(path.join(appRoot, 'public', href.split('?')[0]))).toBe(
      true,
    );
  });

  it('points its start, scope and icons at the mount path and files that exist', () => {
    const href = manifestHref();
    const manifest = JSON.parse(
      readFileSync(path.join(appRoot, 'public', href.split('?')[0]), 'utf8'),
    ) as {
      start_url: string;
      scope: string;
      icons: { src: string }[];
    };
    const url = new URL(`${BASE}${href}`, 'https://erp.example.test');
    expect(new URL(manifest.start_url, url).pathname).toBe(`${BASE}/`);
    expect(new URL(manifest.scope, url).pathname).toBe(`${BASE}/`);
    expect(manifest.icons.length).toBeGreaterThan(0);
    for (const icon of manifest.icons) {
      const pathname = new URL(icon.src, url).pathname;
      expect(pathname.startsWith(`${BASE}/assets/`)).toBe(true);
      expect(
        existsSync(path.join(appRoot, 'public', pathname.slice(BASE.length))),
      ).toBe(true);
    }
  });

  it('is served as the file, not as the page, by a build under a mount path', async () => {
    const router = new Hono();
    registerSpaRoutes(router, {
      basePath: BASE,
      publicBasePath: BASE,
      indexPath: path.join(root, 'index.html'),
    });
    const page = await router.request(`${BASE}/settings/users`);
    expect(await page.text()).toContain(
      `rel="manifest" href="${BASE}${manifestHref()}"`,
    );
    const response = await router.request(`${BASE}${manifestHref()}`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).not.toContain('text/html');
    const manifest = (await response.json()) as { name?: string };
    expect(manifest.name).toBe('Quốc Thắng ERP');
  });
});
