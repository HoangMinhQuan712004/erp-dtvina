/** The rows' arrow-key moves: the row above and below, or the first and the last, among the tree rows of one body. */
export function moveFocus(
  row: HTMLElement,
  step: 1 | -1 | 'first' | 'last',
): void {
  const rows = [
    ...(row.parentElement?.querySelectorAll<HTMLElement>('[data-tree-row]') ??
      []),
  ];
  const target =
    step === 'first'
      ? rows[0]
      : step === 'last'
        ? rows[rows.length - 1]
        : rows[rows.indexOf(row) + step];
  target?.focus();
}
