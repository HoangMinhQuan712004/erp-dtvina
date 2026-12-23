/**
 * What the list row already says of a record, kept for the moment between the click and the record's answer, so the
 * drawer opens with words in it instead of blank bars (nothing is fetched and nothing is kept beyond one record).
 */
export interface RecordPreview {
  readonly path: string;
  readonly title: string;
  readonly parts: readonly string[];
}

let held: RecordPreview | undefined;

const words = (element: Element): string =>
  ((element as HTMLElement).innerText ?? element.textContent ?? '').trim();

export function keepRecordPreview(link: HTMLAnchorElement): void {
  const title = words(link);
  const row = link.closest("tr, [data-slot='data-table-card']");
  const cells = row
    ? [...row.querySelectorAll(":scope > [data-slot='table-cell']")]
    : [];
  const said = cells.length
    ? cells.map(words)
    : words(row ?? link).split('\n');
  held = {
    path: link.pathname,
    title,
    parts: [
      ...new Set(
        said
          .flatMap((text) => text.split('\n'))
          .map((text) => text.trim())
          .filter((text) => text && text !== title),
      ),
    ].slice(0, 6),
  };
}

export function recordPreview(path: string): RecordPreview | undefined {
  return held && held.path.endsWith(path) ? held : undefined;
}
