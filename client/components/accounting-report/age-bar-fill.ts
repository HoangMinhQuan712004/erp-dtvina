/** The fill of the slice at `index` of `count` aged slices: the youngest the lightest. The not yet due slice has its own. */
export function sliceFill(index: number | 'notDue', count: number): string {
  if (index === 'notDue')
    return 'color-mix(in oklab, var(--muted-foreground) 35%, var(--background))';
  const step = count <= 1 ? 1 : index / (count - 1);
  const share = Math.round(28 + step * 72);
  return `color-mix(in oklab, var(--chart-1) ${share}%, var(--background))`;
}
