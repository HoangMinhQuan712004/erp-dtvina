// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { CarboneRenderer } from '../../server/print/renderer.js';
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
});
