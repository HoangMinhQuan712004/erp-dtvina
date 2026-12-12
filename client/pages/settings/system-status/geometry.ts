import type { SystemPoint } from '#hooks/use-system-status';

import type { RowSpec } from './rows.js';

/** The drawing is 1000 units wide and stretched to its box: only rectangles and non-scaling strokes are used. */
export const CHART_W = 1000;
export const PAD = 6;

export interface ChartSpan {
  readonly from: number;
  readonly to: number;
}

export const xOf = (at: number, span: ChartSpan): number =>
  ((at - span.from) / (span.to - span.from)) * CHART_W;

/** The value axis of a row: a share is 0 to 100, anything else from 0 to its own highest number (the size from its range). */
export function scaleOf(
  row: RowSpec,
  points: readonly SystemPoint[],
): { min: number; max: number } {
  if (row.percent) return { min: 0, max: 100 };
  const values = points.map(([, value]) => value);
  const high = Math.max(0, ...values);
  if (row.kind === 'bars') return { min: 0, max: Math.max(high, 3) };
  if (row.kind === 'nightly') return { min: 0, max: Math.max(high, 1) };
  const low = Math.min(...values, high);
  const pad = Math.max((high - low) * 0.15, high * 0.02, 1);
  return { min: Math.max(0, low - pad), max: high + pad };
}

/** The path of a line broken where the data has a gap, and the same path closed down to the floor for the soft fill. */
export function linePaths(
  points: readonly SystemPoint[],
  stepMs: number,
  span: ChartSpan,
  scale: { min: number; max: number },
  height: number,
): { line: string; area: string } {
  const y = (value: number): number =>
    height -
    PAD -
    ((height - 2 * PAD) * (value - scale.min)) / (scale.max - scale.min || 1);
  let line = '';
  let area = '';
  let runStart: number | undefined;
  let previous: SystemPoint | undefined;
  const close = (): void => {
    if (previous && runStart !== undefined)
      area += `L${xOf(previous[0] + stepMs / 2, span).toFixed(1)} ${height - PAD}L${runStart.toFixed(1)} ${height - PAD}Z`;
    runStart = undefined;
  };
  for (const point of points) {
    const x = xOf(point[0] + stepMs / 2, span);
    const gap = previous !== undefined && point[0] - previous[0] > stepMs * 2.5;
    if (previous === undefined || gap) {
      if (gap) close();
      line += `M${x.toFixed(1)} ${y(point[1]).toFixed(1)}`;
      area += `M${x.toFixed(1)} ${y(point[1]).toFixed(1)}`;
      runStart = x;
    } else {
      line += `L${x.toFixed(1)} ${y(point[1]).toFixed(1)}`;
      area += `L${x.toFixed(1)} ${y(point[1]).toFixed(1)}`;
    }
    previous = point;
  }
  close();
  return { line, area };
}

/** A point of a line as a zero-length path, for a round dot. */
export function dotPath(
  at: number,
  value: number,
  stepMs: number,
  span: ChartSpan,
  scale: { min: number; max: number },
  height: number,
): string {
  const y =
    height -
    PAD -
    ((height - 2 * PAD) * (value - scale.min)) / (scale.max - scale.min || 1);
  // Kept off the edge by the dot's own radius, so the newest point is never cut in half.
  const x = Math.min(xOf(at + stepMs / 2, span), CHART_W - 16);
  return `M${x.toFixed(1)} ${y.toFixed(1)}h0`;
}
