import { createHash } from 'node:crypto';

import JSZip from 'jszip';

import { PrintError } from './errors.js';
import type { PrintFormat } from './renderer.js';
import { normalizeTag } from './tags.js';

/**
 * What an uploaded template must be before it is stored (`.agents/rules/print.md`, "Kiểm tệp mẫu"): a real DOCX or XLSX
 * (the bytes, not the name), of a size the application takes, safe to open, and with tags it can resolve. Nothing is
 * written anywhere by this module.
 */

export const MAX_TEMPLATE_BYTES = 5 * 1024 * 1024;
/** What the archive may hold once unpacked, and how many parts it may have. */
const MAX_UNPACKED_BYTES = 60 * 1024 * 1024;
const MAX_ENTRIES = 400;
/** Tags in one file. */
const MAX_TAGS = 3000;

const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04];
/** The old binary Word and Excel files, and the one RTF starts with: named so the person is told what to do. */
const OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0];

export interface CheckedTemplate {
  readonly format: PrintFormat;
  readonly size: number;
  readonly sha256: string;
  /** Every distinct tag, as written, in order of appearance. */
  readonly tags: readonly string[];
}

const startsWith = (bytes: Uint8Array, magic: readonly number[]): boolean =>
  magic.every((byte, at) => bytes[at] === byte);

const unescapeXml = (value: string): string =>
  value
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'")
    .replace(/&amp;/gu, '&');

/** The text of each paragraph (Word) or cell (Excel) of a part, runs joined, so a tag Word split over runs reads whole. */
function blocks(part: string, format: PrintFormat): string[] {
  if (format === 'docx') {
    return part
      .split(/<\/w:p>/u)
      .map((paragraph) =>
        [...paragraph.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/gu)]
          .map((match) => unescapeXml(match[1] ?? ''))
          .join(''),
      )
      .filter(Boolean);
  }
  return [...part.matchAll(/<(?:t|v)(?:\s[^>]*)?>([^<]*)<\/(?:t|v)>/gu)]
    .map((match) => unescapeXml(match[1] ?? ''))
    .filter(Boolean);
}

/** The tags of a block of text; a `{d.` without its `}` is a broken tag, named. */
function tagsIn(block: string, found: string[]): void {
  let at = 0;
  while ((at = block.indexOf('{d.', at)) >= 0) {
    const close = block.indexOf('}', at);
    const another = block.indexOf('{', at + 1);
    if (close < 0 || (another >= 0 && another < close))
      throw new PrintError(
        'TAG_BROKEN',
        `The tag ${block.slice(at, at + 40)} is not closed.`,
        { tag: block.slice(at, at + 40) },
      );
    const tag = block.slice(at, close + 1);
    if (/\s/u.test(tag.replace(/'[^']*'/gu, '').replace(/\([^)]*\)/gu, '')))
      throw new PrintError('TAG_BROKEN', `The tag ${tag} has a space in it.`, {
        tag,
      });
    found.push(tag);
    at = close + 1;
  }
}

/**
 * Whether a template writes any of its words with `{t(...)}`, so the language of a print changes it. A file with none (the
 * forms of the circulars) is in Vietnamese in every language. A tag may be split across runs, so the text is read without its markup.
 */
export async function templateHasWords(bytes: Uint8Array): Promise<boolean> {
  const zip = await JSZip.loadAsync(bytes);
  for (const entry of Object.values(zip.files)) {
    if (entry.dir || !/^(word|xl)\/.*\.xml$/u.test(entry.name)) continue;
    const text = (await entry.async('string')).replace(/<[^>]*>/gu, '');
    if (text.includes('{t(')) return true;
  }
  return false;
}

/**
 * Checks the bytes of an upload. `known` is the set of paths the target offers (`tagPaths`); when given, a tag outside it
 * is refused by name. Throws a {@link PrintError} naming the first thing wrong.
 */
export async function checkTemplate(
  bytes: Uint8Array,
  expected: PrintFormat,
  known?: ReadonlySet<string>,
): Promise<CheckedTemplate> {
  if (bytes.length === 0)
    throw new PrintError('FILE_REQUIRED', 'Choose a template file.');
  if (bytes.length > MAX_TEMPLATE_BYTES)
    throw new PrintError(
      'FILE_TOO_LARGE',
      `A template is at most ${MAX_TEMPLATE_BYTES / 1024 / 1024} MB.`,
      { maxMb: MAX_TEMPLATE_BYTES / 1024 / 1024 },
    );
  if (startsWith(bytes, OLE_MAGIC))
    throw new PrintError(
      'FILE_FORMAT_UNSUPPORTED',
      'This is an old binary Office file (.doc or .xls); save it as .docx or .xlsx.',
    );
  if (!startsWith(bytes, ZIP_MAGIC))
    throw new PrintError(
      'FILE_NOT_OFFICE',
      'The file is not a Word or Excel file.',
    );
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes, { checkCRC32: true });
  } catch {
    throw new PrintError(
      'FILE_CORRUPT',
      'The file cannot be opened; it may be damaged.',
    );
  }
  const names = Object.keys(zip.files);
  if (names.length > MAX_ENTRIES)
    throw new PrintError('FILE_UNSAFE', 'The file holds too many parts.');
  for (const name of names)
    if (name.startsWith('/') || name.includes('..') || name.includes('\\'))
      throw new PrintError(
        'FILE_UNSAFE',
        `The part ${name} has an unsafe path.`,
        {
          part: name,
        },
      );
  if (
    names.some((name) => /vbaProject\.bin$|activeX|\/embeddings\//iu.test(name))
  )
    throw new PrintError(
      'FILE_UNSAFE',
      'A template cannot hold macros, ActiveX or embedded objects.',
    );
  const detected: PrintFormat | undefined = zip.file('word/document.xml')
    ? 'docx'
    : zip.file('xl/workbook.xml')
      ? 'xlsx'
      : undefined;
  if (!zip.file('[Content_Types].xml') || !detected)
    throw new PrintError(
      'FILE_NOT_OFFICE',
      'The file is not a Word or Excel file.',
    );
  if (detected !== expected)
    throw new PrintError(
      'FORMAT_MISMATCH',
      `The file is a ${detected.toUpperCase()}, not a ${expected.toUpperCase()}.`,
      { detected, expected },
    );
  // The size once unpacked, read part by part so a bomb is stopped at the limit and never held whole.
  let unpacked = 0;
  const parts =
    detected === 'docx'
      ? names.filter((name) =>
          /^word\/(document|header\d*|footer\d*)\.xml$/u.test(name),
        )
      : names.filter(
          (name) =>
            name === 'xl/sharedStrings.xml' ||
            /^xl\/worksheets\/sheet\d+\.xml$/u.test(name),
        );
  const found: string[] = [];
  for (const name of names) {
    const entry = zip.files[name];
    if (entry.dir) continue;
    const size = (entry as unknown as { _data?: { uncompressedSize?: number } })
      ._data?.uncompressedSize;
    if (typeof size === 'number') unpacked += size;
    if (unpacked > MAX_UNPACKED_BYTES)
      throw new PrintError(
        'FILE_UNSAFE',
        'The file is too large once unpacked.',
      );
  }
  for (const name of parts) {
    const xml = await zip.file(name)!.async('string');
    for (const block of blocks(xml, detected)) tagsIn(block, found);
  }
  if (found.length > MAX_TAGS)
    throw new PrintError('FILE_UNSAFE', 'The file has too many tags.');
  if (known)
    for (const tag of found) {
      const path = normalizeTag(tag);
      if (!path || !known.has(path))
        throw new PrintError(
          'TAG_UNKNOWN',
          `The tag ${tag} is not one of this type's tags.`,
          { tag },
        );
    }
  return {
    format: detected,
    size: bytes.length,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    tags: [...new Set(found)],
  };
}
