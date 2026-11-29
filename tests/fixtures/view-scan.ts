// The scan a screen that is only READ must pass (owner rules, 2026-11-29): no raw UUID, no stored day (yyyy-mm-dd), no "*" of a
// required field, no field with a "—" for a value. Pure text work, so a jsdom test and a Playwright page (`page.evaluate`) share it.

const UUID =
  /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/giu;
// A stored day: not part of a longer number, so a document number such as "HDB-2026-00345" does not match.
const ISO_DAY = /(?<![\w-])\d{4}-\d{2}-\d{2}(?![\w-])/gu;

export interface ViewScan {
  /** Raw ids shown as text. */
  readonly uuids: readonly string[];
  /** Days written in their stored form. */
  readonly isoDays: readonly string[];
  /** Required-field stars (`data-slot="doc-required"`) drawn on a screen that is only read. */
  readonly stars: number;
  /** Labelled cells whose whole value is a dash. */
  readonly emptyCells: number;
}

/** The text nodes of a tree, a space between them (`textContent` glues neighbours together and hides a boundary). */
function textOf(root: ParentNode): string {
  const doc = (root as Node).ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root as Node, 4);
  const parts: string[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode())
    parts.push(node.nodeValue ?? '');
  return parts.join(' ');
}

/** The raw ids and stored days in a text. Shared by `scanView` and by a Playwright page that sends its own text here. */
export function scanText(text: string): Pick<ViewScan, 'uuids' | 'isoDays'> {
  return { uuids: text.match(UUID) ?? [], isoDays: text.match(ISO_DAY) ?? [] };
}

/** What a read-only screen must not show. `root` is the screen's element (a drawer, a page). */
export function scanView(root: ParentNode): ViewScan {
  const text = textOf(root);
  const dash = new Set(['—', '–', '-']);
  const emptyCells = [
    ...root.querySelectorAll<HTMLElement>(
      '[data-slot="doc-field"], [data-slot="doc-meta"] > div',
    ),
  ].filter((cell) => {
    const parts = [...cell.querySelectorAll('p, dd')].map((part) =>
      (part.textContent ?? '').trim(),
    );
    return parts.length > 0 && parts.every((part) => dash.has(part));
  }).length;
  return {
    ...scanText(text),
    stars: root.querySelectorAll('[data-slot="doc-required"]').length,
    emptyCells,
  };
}

/** The scan as a message for a failed expectation: empty when the screen is clean. */
export function viewProblems(root: ParentNode): string[] {
  const scan = scanView(root);
  return [
    ...scan.uuids.map((id) => `raw id ${id}`),
    ...scan.isoDays.map((day) => `stored day ${day}`),
    ...(scan.stars ? [`${scan.stars} required star(s)`] : []),
    ...(scan.emptyCells ? [`${scan.emptyCells} empty cell(s)`] : []),
  ];
}
