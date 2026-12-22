import path from 'node:path';
import { isFileLoadingAllowed, resolveConfig } from 'vite';
import { afterEach, describe, expect, it, vi } from 'vitest';

const root = path.resolve(import.meta.dirname, '../..');

afterEach(() => {
  vi.unstubAllEnvs();
});

// `pnpm dev` was once behind a public address, where anyone could download these files (2026-12-22).
describe('files the development server sends', () => {
  it('never sends configuration, data or stored passwords, and still sends the client code', async () => {
    vi.stubEnv('APP_BASE_PATH', '/main');
    const config = await resolveConfig(
      { root, configFile: path.join(root, 'vite.config.ts') },
      'serve',
    );
    const allowed = (file: string) =>
      isFileLoadingAllowed(config, path.join(root, file));

    const secret = [
      'config.yml',
      'config.yaml',
      'config.toml',
      'config.json',
      '.env',
      '.env.local',
      '.git/config',
      'storage/database.sqlite',
      'storage/database.sqlite-wal',
      'storage/logs/app.log',
      'storage/ui-workflow/qt-mold/admin.env',
      'admin.env',
      'backup.db',
      'server.key',
      'server.pem',
    ];
    expect(secret.filter(allowed)).toEqual([]);

    const needed = [
      'client/index.tsx',
      'client/theme/index.css',
      'node_modules/some-package/storage/index.js',
      'node_modules/some-package/config.json',
    ];
    expect(needed.filter(allowed)).toEqual(needed);
  }, 60_000);
});
