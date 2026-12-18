import type { TagInfo } from './dto.js';

/**
 * The tags a template may name, per target, as paths without the root (`company.name`, `items[i].qty`). The upload check
 * resolves every tag of a file against this list, so a misspelt tag is refused by name when the file arrives, not found
 * as an empty space on the page.
 */

/** Tags every print has, whatever the target. */
/**
 * The one supplier a file of Yêu cầu báo giá is addressed to. It is not a field of the request, which names several:
 * sending (server/purchasing/rfq-send.ts) puts one in for each file, and a print from the record leaves the lines out.
 */
export const RFQ_SUPPLIER_TAGS: readonly TagInfo[] = [
  {
    tag: '{d.vendor.name}',
    kind: 'text',
    titleKey: null,
    example: 'Công ty TNHH Đông Á',
  },
  {
    tag: '{d.vendor.contactPerson}',
    kind: 'text',
    titleKey: null,
    example: 'Trần Thị Bình',
  },
  {
    tag: '{d.vendor.address}',
    kind: 'text',
    titleKey: null,
    example: '5 Lê Lợi, Đà Nẵng',
  },
  {
    tag: '{d.vendor.phone}',
    kind: 'text',
    titleKey: null,
    example: '0236 382 0000',
  },
  {
    tag: '{d.vendor.email}',
    kind: 'text',
    titleKey: null,
    example: 'baogia@donga.vn',
  },
  {
    tag: '{d.vendor.taxId}',
    kind: 'text',
    titleKey: null,
    example: '0401234567',
  },
];

export const COMMON_TAGS: readonly TagInfo[] = [
  {
    tag: '{d.company.name}',
    kind: 'text',
    titleKey: null,
    example: 'Công ty TNHH Ánh Dương',
  },
  {
    tag: '{d.company.taxId}',
    kind: 'text',
    titleKey: null,
    example: '0312345678',
  },
  {
    tag: '{d.company.address}',
    kind: 'text',
    titleKey: null,
    example: '12 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
  },
  {
    tag: '{d.company.phone}',
    kind: 'text',
    titleKey: null,
    example: '028 3822 0000',
  },
  {
    tag: '{d.company.email}',
    kind: 'text',
    titleKey: null,
    example: 'ketoan@anhduong.vn',
  },
  {
    tag: '{d.company.website}',
    kind: 'text',
    titleKey: null,
    example: 'www.anhduong.vn',
  },
  { tag: '{d.letterhead}', kind: 'boolean', titleKey: null, example: 'true' },
  // The picture at the head of a document's page: its letter head's picture, else the company logo; empty when there is none.
  { tag: '{d.letterHeadImage}', kind: 'text', titleKey: null, example: '' },
  {
    tag: '{d.printedAt}',
    kind: 'date',
    titleKey: null,
    example: '29/11/2026 14:05',
  },
  { tag: '{d.printedAtDay}', kind: 'text', titleKey: null, example: '29' },
  { tag: '{d.printedAtMonth}', kind: 'text', titleKey: null, example: '11' },
  { tag: '{d.printedAtYear}', kind: 'text', titleKey: null, example: '2026' },
  {
    tag: '{d.printedBy}',
    kind: 'text',
    titleKey: null,
    example: 'Nguyễn Văn An',
  },
];

/** `{d.items[i+1].qty:formatN}` as `items[i].qty`: the path the data has, without the repeat marker and formatters. */
export function normalizeTag(tag: string): string | undefined {
  const inner = tag.trim().replace(/^\{/u, '').replace(/\}$/u, '');
  if (!inner.startsWith('d.')) return undefined;
  const pathPart = inner.slice(2).split(':')[0].trim();
  return pathPart
    .replace(/\[i\s*[+-]\s*\d+\]/gu, '[i]')
    .replace(/\[\d+\]/gu, '[i]')
    .replace(/\[i\]/gu, '[i]');
}

/** The set of normalized paths a list of tags names. */
export function tagPaths(tags: readonly TagInfo[]): Set<string> {
  const paths = new Set<string>();
  for (const info of tags) {
    const path = normalizeTag(info.tag);
    if (path) {
      paths.add(path);
      // A table's own `.length`-style helpers are not offered; the table itself may be named.
      const bracket = path.indexOf('[i]');
      if (bracket > 0) paths.add(path.slice(0, bracket));
    }
  }
  return paths;
}

/** Sample data from tag examples: enough for a trial render of a file before it is accepted. */
export function sampleData(tags: readonly TagInfo[]): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const info of tags) {
    const path = normalizeTag(info.tag);
    if (!path) continue;
    const parts = path.split('.');
    let node: Record<string, unknown> = root;
    for (let at = 0; at < parts.length; at += 1) {
      const raw = parts[at];
      const array = raw.endsWith('[i]');
      const key = array ? raw.slice(0, -3) : raw;
      const last = at === parts.length - 1;
      if (array) {
        const list = (node[key] ??= [{}]) as Record<string, unknown>[];
        if (last) list[0].value = info.example;
        else node = list[0]!;
      } else if (last) {
        node[key] = info.example;
      } else {
        node = (node[key] ??= {}) as Record<string, unknown>;
      }
    }
  }
  return root;
}
