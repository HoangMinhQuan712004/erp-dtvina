// @vitest-environment node
import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * A server whose application stopped must exit by itself: the warm LibreOffice, oosplash and the Python bridge are
 * detached children, and when they held the event loop open `node start.mjs` never ended (2026-12-04, `docker stop`
 * waited for SIGKILL). The child program starts the warm converter, converts once and then does nothing; it has to
 * end on its own, and nothing of it may remain.
 */
const installed = (program: string, args: string[]): boolean => {
  try {
    execFileSync(program, args, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
};
const ready =
  installed('soffice', ['--version']) &&
  installed('python3', ['-c', 'import uno']);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe.skipIf(!ready)('warm LibreOffice at shutdown', () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'erp2-warm-shutdown-'));
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('lets the process end by itself and leaves no LibreOffice or bridge behind', async () => {
    const input = path.join(root, 'in.txt');
    await writeFile(input, 'hello');
    const program = path.join(root, 'run.mts');
    const converter = path.resolve('server/print/warm-converter.ts');
    await writeFile(
      program,
      `import { WarmConverter } from ${JSON.stringify(converter)};
const converter = new WarmConverter({ soffice: 'soffice', tempRoot: ${JSON.stringify(root)}, keepWarm: true });
await converter.convert(${JSON.stringify(input)}, ${JSON.stringify(path.join(root, 'out.pdf'))}, 'writer_pdf_Export');
console.log('converted');
`,
    );
    const child = spawn(process.execPath, ['--import', 'tsx', program], {
      cwd: path.resolve('.'),
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    let out = '';
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    const code = await new Promise<number | null>((resolve) => {
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        resolve(-1);
      }, 60_000);
      child.once('exit', (value) => {
        clearTimeout(timer);
        resolve(value);
      });
    });
    expect(out).toContain('converted');
    expect(code).toBe(0);
    await sleep(3000);
    const left = execFileSync('ps', ['-eo', 'pid,args'], { encoding: 'utf8' })
      .split('\n')
      .filter((line) => line.includes(`erp2-warm-${child.pid}`));
    expect(left).toEqual([]);
  }, 90_000);
});
