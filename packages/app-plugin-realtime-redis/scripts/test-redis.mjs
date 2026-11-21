// Runs the Redis integration project. Without REDIS_TEST_PORT it starts a disposable redis:7-alpine container on a
// random loopback port, so cases that pause, kill or restart Redis never touch a shared server, and removes it again.
// `--shared` instead points the non-destructive cases at 127.0.0.1:6379 (the development Redis); cases that need a
// disposable server are then skipped, so a shared run is additional evidence, not the acceptance run.
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:net';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const shared = process.argv.includes('--shared');
const extra = process.argv.slice(2).filter((arg) => arg !== '--shared');
const env = { ...process.env };
let container;

function freePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function docker(...args) {
  return execFileSync('docker', args, { encoding: 'utf8' }).trim();
}

try {
  if (shared) {
    env.REDIS_TEST_HOST ??= '127.0.0.1';
    env.REDIS_TEST_PORT ??= '6379';
    delete env.REDIS_TEST_CONTAINER;
  } else if (!env.REDIS_TEST_PORT) {
    container = `erp2-redis-test-${path.basename(root)}-${randomBytes(4).toString('hex')}`;
    // A fixed host port, so the restart cases reconnect to the same address; no --rm, so stopping keeps it.
    const port = await freePort();
    docker(
      'run',
      '-d',
      '--name',
      container,
      '-p',
      `127.0.0.1:${port}:6379`,
      'redis:7-alpine',
      'redis-server',
      '--appendonly',
      'yes',
      '--maxmemory-policy',
      'noeviction',
    );
    env.REDIS_TEST_HOST = '127.0.0.1';
    env.REDIS_TEST_PORT = String(port);
    env.REDIS_TEST_CONTAINER = container;
    for (let attempt = 0; ; attempt += 1) {
      const ping = spawnSync(
        'docker',
        ['exec', container, 'redis-cli', 'ping'],
        {
          encoding: 'utf8',
        },
      );
      if (ping.stdout.trim() === 'PONG') break;
      if (attempt > 50) throw new Error('The disposable Redis did not start.');
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  const result = spawnSync(
    'pnpm',
    ['exec', 'vitest', 'run', '--project', 'redis', '--maxWorkers=1', ...extra],
    { cwd: root, env, stdio: 'inherit' },
  );
  process.exitCode = result.status ?? 1;
} finally {
  if (container)
    spawnSync('docker', ['rm', '-f', container], { stdio: 'ignore' });
}
