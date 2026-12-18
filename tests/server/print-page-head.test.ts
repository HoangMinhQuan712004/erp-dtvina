// @vitest-environment node
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import { headPicture } from '../../server/print/letter-head.js';
import { CarboneRenderer } from '../../server/print/renderer.js';
import { shippedTemplate } from '../../server/print/seeds.js';

/**
 * The page head of a document print (`.agents/rules/print.md`, "Đầu trang của chứng từ"): the logo at the left, the company's words at the
 * right, a rule under it; a line without data is not printed, label included; the forms of the Circular keep their own head.
 */

const run = promisify(execFile);

/** A valid 2 x 1 pixel PNG (the converter must be able to draw it). */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAYAAAD0In+KAAAAD0lEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
  'base64',
);
const dataUrl = (bytes: Buffer, type = 'image/png'): string =>
  `data:${type};base64,${bytes.toString('base64')}`;

/** The header of a PNG that says it is `width` x `height` (enough for the size to be read). */
const pngOf = (width: number, height: number): Buffer => {
  const bytes = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
};

describe('the picture of the page head', () => {
  it('takes the letter head picture first, then the company logo, and none when there is neither', () => {
    const own = dataUrl(PNG);
    const logo = dataUrl(pngOf(100, 100));
    expect(headPicture(own, logo, true).letterHeadImage).toBe(own);
    expect(headPicture('', logo, true).letterHeadImage).toBe(logo);
    expect(headPicture(null, null, true).letterHeadImage).toBe('');
    expect(headPicture(undefined, '', true)).toEqual({
      letterHeadImage: '',
      letterHeadImageWidth: 0,
      letterHeadImageHeight: 0,
    });
  });

  it('prints no picture when the person turned the company header off', () => {
    expect(headPicture(dataUrl(PNG), dataUrl(PNG), false).letterHeadImage).toBe(
      '',
    );
  });

  it('keeps the shape of the picture within 18 mm high and 50 mm wide', () => {
    // 480 x 160 (3:1): the width limit (189 px) is the narrower, so 189 x 63.
    expect(headPicture('', dataUrl(pngOf(480, 160)), true)).toMatchObject({
      letterHeadImageWidth: 189,
      letterHeadImageHeight: 63,
    });
    // 200 x 400 (1:2): the height limit (68 px) is the narrower, so 34 x 68.
    expect(headPicture('', dataUrl(pngOf(200, 400)), true)).toMatchObject({
      letterHeadImageWidth: 34,
      letterHeadImageHeight: 68,
    });
  });

  it('skips a picture the converter cannot draw and uses the next one', () => {
    const webp = dataUrl(
      Buffer.from('RIFF....WEBPVP8 ........................'),
      'image/webp',
    );
    const logo = dataUrl(PNG);
    expect(headPicture(webp, logo, true).letterHeadImage).toBe(logo);
    expect(headPicture(webp, webp, true).letterHeadImage).toBe('');
    expect(headPicture('data:image/svg+xml;base64,PHN2Zz4=', '', true)).toMatchObject(
      { letterHeadImage: '' },
    );
  });
});

describe('the page head on a shipped template', () => {
  const renderer = new CarboneRenderer();
  const company = {
    name: 'Cong ty Minh An',
    taxId: '0312345678',
    address: '12 Nguyen Hue',
    phone: '028 3822 0000',
    email: 'ketoan@minhan.vn',
    website: 'www.minhan.vn',
  };
  const empty = { name: '', taxId: '', address: '', phone: '', email: '', website: '' };
  const invoice = {
    number: 'HDB-1',
    invoiceTitle: 'HOA DON BAN HANG',
    customerName: 'Khach le',
    items: [],
  };

  async function pdf(
    file: string,
    data: Record<string, unknown>,
  ): Promise<{ text: string; images: number }> {
    const rendered = await renderer.render({
      format: 'docx',
      template: shippedTemplate(file),
      data,
      output: 'pdf',
      language: 'vi-VN',
    });
    const directory = await mkdtemp(path.join(tmpdir(), 'erp2-head-'));
    try {
      const target = path.join(directory, 'print.pdf');
      await writeFile(target, rendered.bytes);
      const text = (await run('pdftotext', ['-layout', target, '-'])).stdout;
      const list = (await run('pdfimages', ['-list', target])).stdout;
      // Two header lines, then one row per image (a soft mask counts as a row of its own).
      const images = list
        .split('\n')
        .filter((line) => /^\s*\d+\s+\d+\s+image\b/u.test(line)).length;
      return { text, images };
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  it('prints the logo, the company lines and a rule on an invoice', async () => {
    const result = await pdf('hoa-don-ban.docx', {
      ...invoice,
      company,
      letterhead: true,
      ...headPicture('', dataUrl(PNG), true),
    });
    expect(result.images).toBeGreaterThan(0);
    expect(result.text).toContain('CONG TY MINH AN');
    expect(result.text).toContain('Mã số thuế: 0312345678');
    expect(result.text).toContain('Địa chỉ: 12 Nguyen Hue');
    expect(result.text).toContain('Điện thoại: 028 3822 0000');
    expect(result.text).toContain('Email: ketoan@minhan.vn');
    expect(result.text).toContain('Trang web: www.minhan.vn');
  });

  it('hides a line without data, label included, and moves the words to the left when there is no logo', async () => {
    const result = await pdf('hoa-don-ban.docx', {
      ...invoice,
      company: { ...empty, name: 'Cong ty Minh An', email: 'ketoan@minhan.vn' },
      letterhead: true,
      ...headPicture('', '', true),
    });
    expect(result.images).toBe(0);
    expect(result.text).toContain('Email: ketoan@minhan.vn');
    expect(result.text).not.toContain('Điện thoại');
    expect(result.text).not.toContain('Trang web');
    // The customer's own address and tax code lines (dotted leaders) stay; the company's are gone.
    expect(result.text.match(/Địa chỉ/gu)).toHaveLength(1);
    expect(result.text.match(/Mã số thuế/gu)).toHaveLength(1);
    expect(result.text).not.toContain('Mã số thuế: 0312345678');
    const first = result.text.split('\n').find((line) => line.trim())!;
    expect(first.startsWith(' ')).toBe(false);
  });

  it('prints nothing of the head when the company header is off', async () => {
    const result = await pdf('hoa-don-ban.docx', {
      ...invoice,
      company: empty,
      letterhead: false,
      ...headPicture('', dataUrl(PNG), false),
    });
    expect(result.images).toBe(0);
    expect(result.text).not.toContain('Email');
    expect(result.text).not.toContain('Điện thoại');
    expect(result.text.split('\n').find((line) => line.trim())).toContain(
      'HOA DON BAN HANG',
    );
  });

  it('is on every standard template and on none of the Circular forms', async () => {
    const files = await readdir(
      path.join(import.meta.dirname, '../../server/print/templates'),
    );
    const circular = (file: string): boolean =>
      !/(-chuan|^hoa-don-|^phieu-ke-toan|^dunning-thu-nhac-no)/u.test(file);
    for (const file of files.filter((name) => name.endsWith('.docx'))) {
      const zip = await JSZip.loadAsync(
        await readFile(
          path.join(import.meta.dirname, '../../server/print/templates', file),
        ),
      );
      const xml = await zip.file('word/document.xml')!.async('string');
      expect({ file, head: xml.includes('{d.letterHeadImage}') }).toEqual({
        file,
        head: !circular(file),
      });
    }
  });
});
