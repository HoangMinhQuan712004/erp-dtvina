// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CarboneRenderer, printWarmAlways } from '../../server/print/renderer.js';
import { WarmConverter } from '../../server/print/warm-converter.js';
import { templatesDirectory } from '../../server/print/seeds.js';

/**
 * The PDF through the warm LibreOffice (server/print/warm-converter.ts) is the PDF of the cold `soffice --convert-to`,
 * the second conversion does not start a program again, and a missing Python or UNO falls back to the cold way.
 * Needs LibreOffice and `pdftotext` (poppler); skipped where they are not installed.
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
  installed('python3', ['-c', 'import uno']) &&
  installed('pdftotext', ['-v']);

const textOf = async (root: string, bytes: Uint8Array, name: string) => {
  const file = path.join(root, `${name}.pdf`);
  const { writeFile } = await import('node:fs/promises');
  await writeFile(file, bytes);
  return execFileSync('pdftotext', ['-layout', file, '-'], {
    encoding: 'utf8',
  });
};

describe.skipIf(!ready)('warm LibreOffice conversion', () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'erp2-warm-test-'));
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const request = async () => ({
    format: 'docx' as const,
    output: 'pdf' as const,
    data: {},
    template: await readFile(path.join(templatesDirectory(), 'b01-dn.docx')),
  });

  it('gives the same pages and text as a fresh soffice, and then runs faster', async () => {
    const cold = new CarboneRenderer({ tempRoot: root, warm: false });
    const warm = new CarboneRenderer({ tempRoot: root, warm: true });
    try {
      const expected = await textOf(
        root,
        (await cold.render(await request())).bytes,
        'cold',
      );
      const first = await warm.render(await request());
      expect(await textOf(root, first.bytes, 'warm-1')).toBe(expected);
      const started = performance.now();
      const second = await warm.render(await request());
      const secondMs = performance.now() - started;
      expect(await textOf(root, second.bytes, 'warm-2')).toBe(expected);
      // A cold start is two seconds or more; a warm conversion of this template is under one on an idle machine.
      expect(secondMs).toBeLessThan(2500);
      expect(await warm.leftovers()).toEqual([]);
    } finally {
      warm.stop();
    }
  }, 120_000);

  it('runs cold when the Python bridge is missing', async () => {
    const renderer = new CarboneRenderer({
      tempRoot: root,
      warm: true,
      python: '/nonexistent/python3',
    });
    try {
      const out = await renderer.render(await request());
      expect(out.mimeType).toBe('application/pdf');
      expect(out.bytes.byteLength).toBeGreaterThan(1000);
    } finally {
      renderer.stop();
    }
  }, 120_000);

  it('takes LibreOffice down when the process that owns it is killed', async () => {
    const { spawn } = await import('node:child_process');
    const script = `
      import { WarmConverter } from './server/print/warm-converter.ts';
      const converter = new WarmConverter({ soffice: 'soffice', tempRoot: ${JSON.stringify(root)} });
      converter.prime();
      setInterval(() => {}, 1000);
      console.log('pid ' + process.pid);
    `;
    const owner = spawn('node', ['--import', 'tsx', '--input-type=module', '-e', script], {
      cwd: path.resolve(import.meta.dirname, '../..'),
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const ownerPid = await new Promise<number>((resolve, reject) => {
      owner.stdout.on('data', (chunk: Buffer) => {
        const found = /pid (\d+)/u.exec(chunk.toString());
        if (found) resolve(Number(found[1]));
      });
      owner.once('exit', () => reject(new Error('the owner stopped early')));
    });
    const running = () => {
      try {
        return execFileSync('pgrep', ['-f', `erp2-warm-${ownerPid}/`], { encoding: 'utf8' }).trim() !== '';
      } catch {
        return false;
      }
    };
    // Wait until LibreOffice is up, then kill the owner without a chance to clean up.
    for (let i = 0; i < 60 && !running(); i += 1) await new Promise((r) => setTimeout(r, 500));
    expect(running()).toBe(true);
    owner.kill('SIGKILL');
    for (let i = 0; i < 40 && running(); i += 1) await new Promise((r) => setTimeout(r, 500));
    const left = (() => { try { return execFileSync('pgrep', ['-af', `erp2-warm-${ownerPid}/`], { encoding: 'utf8' }); } catch { return ''; } })();
    expect(left).toBe('');
  }, 120_000);

  describe('kept warm', () => {
    const mine = () => {
      try {
        return execFileSync('pgrep', ['-f', `erp2-warm-${process.pid}/`], { encoding: 'utf8' }).trim() !== '';
      } catch {
        return false;
      }
    };
    const waitFor = async (want: boolean, ms: number) => {
      for (let i = 0; i < ms / 250 && mine() !== want; i += 1) await new Promise((r) => setTimeout(r, 250));
      return mine();
    };

    it('stays after the idle time with keepWarm, and goes without it', async () => {
      const kept = new WarmConverter({ soffice: 'soffice', tempRoot: root, idleMs: 1500, keepWarm: true });
      kept.prime();
      try {
        expect(await waitFor(true, 30_000)).toBe(true);
        await new Promise((r) => setTimeout(r, 4000));
        expect(mine()).toBe(true);
      } finally {
        kept.stop();
      }
      expect(await waitFor(false, 20_000)).toBe(false);
      const idle = new WarmConverter({ soffice: 'soffice', tempRoot: root, idleMs: 1500 });
      idle.prime();
      try {
        expect(await waitFor(true, 30_000)).toBe(true);
        expect(await waitFor(false, 20_000)).toBe(false);
      } finally {
        idle.stop();
      }
    }, 120_000);

    it('is on in production, off in development and off by setting', () => {
      expect(printWarmAlways({ NODE_ENV: 'production' })).toBe(true);
      expect(printWarmAlways({ NODE_ENV: 'development' })).toBe(false);
      expect(printWarmAlways({})).toBe(false);
      expect(printWarmAlways({ NODE_ENV: 'production', PRINT_WARM_ALWAYS: '0' })).toBe(false);
      expect(printWarmAlways({ NODE_ENV: 'production', PRINT_WARM_CONVERTER: '0' })).toBe(false);
      expect(printWarmAlways({ PRINT_WARM_ALWAYS: '1' })).toBe(true);
    });
  });
});
