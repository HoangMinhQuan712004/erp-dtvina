// @vitest-environment node
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import JSZip from 'jszip';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { PrintError } from '../../server/print/errors.js';
import { CarboneRenderer } from '../../server/print/renderer.js';
import {
  SEED_TEMPLATES,
  shippedTemplate,
  templatesDirectory,
} from '../../server/print/seeds.js';
import {
  checkTemplate,
  MAX_TEMPLATE_BYTES,
} from '../../server/print/template-check.js';

const dir = templatesDirectory();
const shipped = (file: string): Promise<Buffer> => readFile(path.join(dir, file));

/** The error code a promise ends with (the test fails when it does not end with an error). */
async function codeOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    if (error instanceof PrintError) return error.reason;
    throw error;
  }
  throw new Error('Expected a PrintError.');
}

async function mutate(from: string, to: string): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(await shipped('phieu-thu-01-tt.docx'));
  const xml = await zip.file('word/document.xml')!.async('string');
  zip.file('word/document.xml', xml.replace(from, to));
  return zip.generateAsync({ type: 'uint8array' });
}

describe('shipped templates', () => {
  it('are carried as TypeScript, equal to the .docx sources', async () => {
    for (const seed of SEED_TEMPLATES)
      expect(shippedTemplate(seed.file).equals(await shipped(seed.file))).toBe(true);
  });
});

describe('checkTemplate', () => {
  it('accepts every shipped template and lists its tags', async () => {
    for (const seed of SEED_TEMPLATES) {
      const checked = await checkTemplate(await shipped(seed.file), 'docx');
      expect(checked.format).toBe('docx');
      expect(checked.tags.length).toBeGreaterThan(0);
    }
  });

  it('names a tag that is not closed', async () => {
    const bytes = await mutate('{d.number}', '{d.number');
    expect(await codeOf(checkTemplate(bytes, 'docx'))).toBe('TAG_BROKEN');
  });

  it('names a tag the target does not offer', async () => {
    const bytes = await mutate('{d.number}', '{d.numbr}');
    expect(
      await codeOf(checkTemplate(bytes, 'docx', new Set(['d.number']))),
    ).toBe('TAG_UNKNOWN');
  });

  it('refuses text, an old binary Office file, a damaged zip and an empty file', async () => {
    expect(
      await codeOf(checkTemplate(new TextEncoder().encode('xin chao'), 'docx')),
    ).toBe('FILE_NOT_OFFICE');
    expect(
      await codeOf(
        checkTemplate(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1, 2]), 'docx'),
      ),
    ).toBe('FILE_FORMAT_UNSUPPORTED');
    expect(
      await codeOf(
        checkTemplate(
          new Uint8Array([0x50, 0x4b, 3, 4, 9, 9, 9, 9, 9, 9, 9, 9]),
          'docx',
        ),
      ),
    ).toBe('FILE_CORRUPT');
    expect(await codeOf(checkTemplate(new Uint8Array(0), 'docx'))).toBe(
      'FILE_REQUIRED',
    );
  });

  it('refuses a file over the size limit', async () => {
    expect(
      await codeOf(
        checkTemplate(new Uint8Array(MAX_TEMPLATE_BYTES + 1), 'docx'),
      ),
    ).toBe('FILE_TOO_LARGE');
  });

  it('refuses a Word file when an Excel one is expected', async () => {
    const code = await codeOf(
      checkTemplate(await shipped('phieu-thu-01-tt.docx'), 'xlsx'),
    );
    expect(code).toBe('FORMAT_MISMATCH');
  });
});

describe('CarboneRenderer', () => {
  let root: string;
  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'erp2-print-test-'));
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function documentText(bytes: Buffer): Promise<string> {
    const zip = await JSZip.loadAsync(bytes);
    const xml = await zip.file('word/document.xml')!.async('string');
    return xml
      .replace(/<\/w:p>/gu, '\n')
      .replace(/<[^>]+>/gu, '')
      .replace(/&lt;/gu, '<')
      .replace(/&gt;/gu, '>')
      .replace(/&quot;/gu, '"')
      .replace(/&apos;/gu, "'")
      .replace(/&amp;/gu, '&');
  }

  const base = {
    number: 'HDM-TEST-1',
    company: { name: 'Công ty TNHH Thương mại Minh An' },
  };
  const line = (n: number) => ({
    idx: n,
    name: `Mặt hàng ${n} & "đặc biệt" <b>`,
    qty: n,
    qtyText: String(n),
    rate: 1000 * n,
    rateText: `${n}.000`,
    amount: 1000 * n * n,
    amountText: `${n * n}.000`,
  });

  it('fills a Word template with no lines, one line and many lines', async () => {
    const renderer = new CarboneRenderer({ tempRoot: root });
    const template = await shipped('hoa-don-mua.docx');
    for (const count of [0, 1, 40]) {
      const out = await renderer.render({
        format: 'docx',
        template,
        output: 'document',
        data: {
          ...base,
          items: Array.from({ length: count }, (_, i) => line(i + 1)),
        },
      });
      expect(out.extension).toBe('docx');
      const text = await documentText(out.bytes);
      expect(text).toContain('HDM-TEST-1');
      expect(text).toContain('Công ty TNHH Thương mại Minh An');
      expect(text).not.toContain('{d.');
    }
    expect(await renderer.leftovers()).toEqual([]);
  });

  it('keeps Vietnamese text and special characters whole', async () => {
    const renderer = new CarboneRenderer({ tempRoot: root });
    const out = await renderer.render({
      format: 'docx',
      template: await shipped('phieu-thu-01-tt.docx'),
      output: 'document',
      data: { number: 'PT-<1>&"2"', company: { name: 'Đặng Thị Ánh Nguyệt' } },
    });
    const text = await documentText(out.bytes);
    expect(text).toContain('PT-<1>&"2"');
    expect(text).toContain('Đặng Thị Ánh Nguyệt');
  });

  it('reports a missing converter by name and leaves no directory behind', async () => {
    const renderer = new CarboneRenderer({
      tempRoot: root,
      soffice: path.join(root, 'no-such-soffice'),
    });
    const code = await codeOf(
      renderer.render({
        format: 'docx',
        template: await shipped('phieu-thu-01-tt.docx'),
        output: 'pdf',
        data: { number: 'PT-1' },
      }),
    );
    expect(code).toBe('CONVERTER_MISSING');
    expect(await renderer.leftovers()).toEqual([]);
  });

  it('kills a conversion that runs past the limit and leaves no directory behind', async () => {
    const slow = path.join(root, 'slow-soffice');
    await writeFile(slow, '#!/bin/sh\nsleep 30\n');
    await chmod(slow, 0o755);
    const renderer = new CarboneRenderer({
      tempRoot: root,
      soffice: slow,
      timeoutMs: 700,
    });
    const started = Date.now();
    const code = await codeOf(
      renderer.render({
        format: 'docx',
        template: await shipped('phieu-thu-01-tt.docx'),
        output: 'pdf',
        data: { number: 'PT-1' },
      }),
    );
    expect(code).toBe('CONVERTER_TIMEOUT');
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(await renderer.leftovers()).toEqual([]);
  });
});
