/** The rows' arrow-key moves: the row above and below, among the tree rows of the same body. */
export function moveFocus(row: HTMLElement, step: 1 | -1): void {
  const rows = [
    ...(row.parentElement?.querySelectorAll<HTMLElement>('[data-tree-row]') ??
      []),
  ];
  rows[rows.indexOf(row) + step]?.focus();
}
