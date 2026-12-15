import type { DatabaseConnection } from '@nocobase/db';

import { pictureSize } from './pictures.js';

const ENTITIES: Readonly<Record<string, string>> = {
  '&nbsp;': ' ',
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};

/** The words of a letter head's HTML: a Word template cannot draw HTML, so the header is its text, one line for each block. */
export function plainText(html: string): string {
  return html
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/giu, '')
    .replace(/<\s*(br|\/p|\/div|\/h[1-6]|\/tr|\/li)\b[^>]*>/giu, '\n')
    .replace(/<[^>]*>/gu, '')
    .replace(/&(nbsp|amp|lt|gt|quot|#39);/gu, (entity) => ENTITIES[entity] ?? entity)
    .split('\n')
    .map((line) => line.replace(/\s+/gu, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/**
 * A letter head (`printing/doctype/letter_head`) as the prints use it: the header and the footer each as an image (a data URL) or as the
 * words of its HTML (a Word or Excel file cannot draw HTML), with the size the letter head gives the image.
 */
export interface LetterHeadPart {
  readonly text: string;
  readonly image: string;
  readonly height: number;
  readonly width: number;
}

export interface LetterHeadParts {
  readonly header: LetterHeadPart;
  readonly footer: LetterHeadPart;
}

type Row = Record<string, unknown>;

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';
const size = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

/** The parts of a letter head row; empty parts when there is none. */
export function letterHeadParts(head: Row | undefined): LetterHeadParts {
  const part = (kind: 'header' | 'footer'): LetterHeadPart => {
    if (!head) return { text: '', image: '', height: 0, width: 0 };
    const header = kind === 'header';
    if (text(header ? head.source : head.footerSource) === 'image')
      return {
        text: '',
        image: text(header ? head.image : head.footerImage),
        height: size(header ? head.imageHeight : head.footerImageHeight),
        width: size(header ? head.imageWidth : head.footerImageWidth),
      };
    return {
      text: plainText(text(header ? head.content : head.footer)),
      image: '',
      height: 0,
      width: 0,
    };
  };
  return { header: part('header'), footer: part('footer') };
}

/** The letter head of a record id, or none. */
export async function readLetterHead(
  connection: DatabaseConnection,
  id: string,
): Promise<LetterHeadParts | undefined> {
  if (!id) return undefined;
  const head = await connection.query
    .selectFrom('letterHeads')
    .selectAll()
    .where('id', '=', id)
    .executeTakeFirst<Row>();
  return head ? letterHeadParts(head) : undefined;
}

/**
 * The letter head a report is printed on (`report_print.js:default_letter_head`, `print_utils.js`): the company's
 * `default_letter_head_report`, else the report letter head turned on as the default (`letter_head.py:set_as_default`, which sets the
 * `letter_head_report` default for a letter head `for Report`). A report of this application has no letter head of its own.
 */
export async function reportLetterHead(
  connection: DatabaseConnection,
): Promise<LetterHeadParts | undefined> {
  const company = await connection.query
    .selectFrom('companies')
    .select(['defaultLetterHeadReport'])
    .limit(1)
    .executeTakeFirst<{ defaultLetterHeadReport: string | null }>();
  if (company?.defaultLetterHeadReport)
    return readLetterHead(connection, company.defaultLetterHeadReport);
  const standard = await connection.query
    .selectFrom('letterHeads')
    .select(['id'])
    .where('letterHeadFor', '=', 'report')
    .where('isDefault', '=', true)
    .where('active', '=', true)
    .limit(1)
    .executeTakeFirst<{ id: string }>();
  return standard ? readLetterHead(connection, standard.id) : undefined;
}

/** The height of the company's logo above a report, in pixels; the width follows the picture's shape. */
const LOGO_HEIGHT = 60;

/** The company's logo as the top of a report, when the report's letter head brings no picture of its own. */
export async function reportLogo(
  connection: DatabaseConnection,
  head: LetterHeadParts | undefined,
): Promise<LetterHeadPart | undefined> {
  if (head?.header.image) return undefined;
  const company = await connection.query
    .selectFrom('companies')
    .select(['companyLogo'])
    .limit(1)
    .executeTakeFirst<{ companyLogo: string | null }>();
  return company?.companyLogo
    ? { text: '', image: company.companyLogo, height: LOGO_HEIGHT, width: 0 }
    : undefined;
}

/** The tallest and widest the picture of the page head may be, in pixels at 96 dpi: 18 mm high, 50 mm wide. */
const HEAD_MAX_HEIGHT = 68;
const HEAD_MAX_WIDTH = 189;

export interface HeadPicture {
  readonly letterHeadImage: string;
  readonly letterHeadImageWidth: number;
  readonly letterHeadImageHeight: number;
}

/**
 * The picture at the left of the page head every document print has: the picture of the letter head the document uses when that has
 * one, else the company's logo (System settings, Company, Biểu trưng), else none (the words of the head then start at the left).
 * `letterhead` false (the "Company header" switch of the print box off) gives none. The size is read from the picture itself, so its
 * shape is kept: at most 18 mm high and 50 mm wide. A picture the converter cannot draw is dropped.
 */
export function headPicture(
  ownImage: unknown,
  companyLogo: unknown,
  letterhead: boolean,
): HeadPicture {
  const none = {
    letterHeadImage: '',
    letterHeadImageWidth: 0,
    letterHeadImageHeight: 0,
  };
  if (!letterhead) return none;
  for (const candidate of [ownImage, companyLogo]) {
    const url = text(candidate);
    const match = /^data:image\/[a-z+.-]+;base64,([A-Za-z0-9+/=\s]+)$/u.exec(url);
    if (!match?.[1]) continue;
    const size = pictureSize(Buffer.from(match[1], 'base64'));
    if (!size || !size.width || !size.height) continue;
    const scale = Math.min(
      HEAD_MAX_HEIGHT / size.height,
      HEAD_MAX_WIDTH / size.width,
    );
    return {
      letterHeadImage: url,
      letterHeadImageWidth: Math.max(1, Math.round(size.width * scale)),
      letterHeadImageHeight: Math.max(1, Math.round(size.height * scale)),
    };
  }
  return none;
}
