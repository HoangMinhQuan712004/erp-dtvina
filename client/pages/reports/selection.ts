/**
 * Picking a block of cells the way a spreadsheet does: drag, Shift with a click or an arrow, then Ctrl+C. The marks are
 * put on the cells by hand so that picking draws no row again; the figures come from the lines, never from the screen.
 */
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

import { FILL_ROWS_EVENT } from '#components/data-table/row-window';

import { cellText } from './words.js';
import type { Column, Formats, Line } from './model.js';
import type { TFunction } from './specs.js';

export interface SelectionStats {
  readonly cells: number;
  readonly sum: number | null;
  readonly average: number | null;
}

interface Point {
  readonly row: string;
  readonly col: string;
}

interface Options {
  readonly rows: readonly Line[];
  readonly columns: readonly Column[];
  readonly t: TFunction;
  readonly fmt: Formats;
  readonly language: string;
  readonly onStats: (stats: SelectionStats | undefined) => void;
  readonly onDrill: (column: Column, line: Line) => void;
}

const SKIP = new Set(['n', 'actions']);

/** A figure as a spreadsheet takes it in: no thousands mark, the person's own decimal mark. */
function copied(column: Column, line: Line, o: Options): string {
  const value = line.v[column.id];
  if (
    typeof value === 'number' &&
    column.kind !== 'change' &&
    !(column.kind === 'days' && column.text)
  ) {
    if (value === 0) return '';
    const percent = column.kind === 'percent';
    const text = new Intl.NumberFormat(o.language, {
      useGrouping: false,
      maximumFractionDigits: percent ? 2 : 6,
    }).format(percent ? value * 100 : value);
    return percent ? `${text}%` : text;
  }
  return cellText(column, line, o.t, o.fmt).replace(/[\t\n]/g, ' ');
}

export function useCellSelection(
  container: RefObject<HTMLDivElement | null>,
  options: Options,
): void {
  const latest = useRef(options);
  const range = useRef<{ anchor: Point; focus: Point } | undefined>(undefined);
  const paint = useRef<() => void>(() => undefined);

  useLayoutEffect(() => {
    latest.current = options;
  });

  useEffect(() => {
    const root = container.current;
    if (!root) return;
    const trs = () => [
      ...root.querySelectorAll<HTMLTableRowElement>(
        'tbody tr[data-report-row]',
      ),
    ];
    const colsOf = (tr: HTMLElement | undefined) =>
      [...(tr?.querySelectorAll<HTMLElement>(':scope > td[data-column]') ?? [])]
        .map((td) => td.dataset.column!)
        .filter((id) => !SKIP.has(id));

    // A long table keeps only the rows near the window: a block is picked and copied from all of them.
    const fill = () =>
      root
        .querySelector('table')
        ?.dispatchEvent(new Event(FILL_ROWS_EVENT, { bubbles: true }));

    /** The picked block as row keys and column ids, in the order drawn. */
    const block = () => {
      const current = range.current;
      if (!current) return undefined;
      const rows = trs();
      const keys = rows.map((tr) => tr.dataset.reportRow!);
      const cols = colsOf(rows[0]);
      const r1 = keys.indexOf(current.anchor.row);
      const r2 = keys.indexOf(current.focus.row);
      const c1 = cols.indexOf(current.anchor.col);
      const c2 = cols.indexOf(current.focus.col);
      if (r1 < 0 || r2 < 0 || c1 < 0 || c2 < 0) return undefined;
      return {
        rows: rows.slice(Math.min(r1, r2), Math.max(r1, r2) + 1),
        cols: cols.slice(Math.min(c1, c2), Math.max(c1, c2) + 1),
      };
    };

    let marked: HTMLElement[] = [];
    paint.current = () => {
      for (const node of marked) {
        delete node.dataset.selected;
        delete node.dataset.focus;
      }
      marked = [];
      const found = block();
      const o = latest.current;
      if (!found) {
        o.onStats(undefined);
        return;
      }
      const lines = new Map(o.rows.map((line) => [line.key, line]));
      const columns = new Map(o.columns.map((column) => [column.id, column]));
      const figures: number[] = [];
      for (const tr of found.rows) {
        const line = lines.get(tr.dataset.reportRow!);
        for (const col of found.cols) {
          const td = tr.querySelector<HTMLElement>(
            `:scope > td[data-column="${col}"]`,
          );
          if (!td) continue;
          td.dataset.selected = '';
          const focus = range.current!.focus;
          if (focus.row === tr.dataset.reportRow && focus.col === col)
            td.dataset.focus = '';
          marked.push(td);
          const kind = columns.get(col)?.kind;
          const value = line?.v[col];
          if (
            (kind === 'number' || kind === 'money') &&
            typeof value === 'number'
          )
            figures.push(value);
        }
      }
      const sum = figures.length
        ? Math.round(figures.reduce((a, b) => a + b, 0) * 1e6) / 1e6
        : null;
      o.onStats({
        cells: marked.length,
        sum,
        average: sum === null ? null : sum / figures.length,
      });
    };

    const pointOf = (target: EventTarget | null): Point | undefined => {
      const td = (target as HTMLElement | null)?.closest?.<HTMLElement>(
        'td[data-column]',
      );
      const tr = td?.closest<HTMLElement>('tr[data-report-row]');
      if (!td || !tr || !root.contains(td) || SKIP.has(td.dataset.column!))
        return undefined;
      return { row: tr.dataset.reportRow!, col: td.dataset.column! };
    };
    const drill = (point: Point) => {
      const o = latest.current;
      const column = o.columns.find((c) => c.id === point.col);
      const line = o.rows.find((l) => l.key === point.row);
      const value = line?.v[point.col];
      if (
        column?.drill &&
        line &&
        value !== null &&
        value !== undefined &&
        value !== 0
      )
        o.onDrill(column, line);
    };

    let drag: { moved: boolean; shift: boolean; start: Point } | undefined;
    let pointer = 'mouse';
    const interactive = 'a,button,input,[role=checkbox]';
    const down = (event: PointerEvent) => {
      pointer = event.pointerType;
      if (
        event.button !== 0 ||
        pointer !== 'mouse' ||
        (event.target as HTMLElement).closest(interactive)
      )
        return;
      const point = pointOf(event.target);
      if (!point) return;
      event.preventDefault();
      root.focus({ preventScroll: true });
      if (event.shiftKey) fill();
      range.current = {
        anchor: event.shiftKey && range.current ? range.current.anchor : point,
        focus: point,
      };
      drag = { moved: false, shift: event.shiftKey, start: point };
      paint.current();
    };
    const move = (event: PointerEvent) => {
      if (!drag) return;
      const point = pointOf(event.target);
      if (!point || !range.current) return;
      const focus = range.current.focus;
      if (point.row === focus.row && point.col === focus.col) return;
      if (!drag.moved) fill();
      drag.moved = true;
      range.current = { anchor: range.current.anchor, focus: point };
      paint.current();
    };
    const up = () => {
      const done = drag;
      drag = undefined;
      if (done && !done.moved && !done.shift) drill(done.start);
    };
    // A finger does not drag out a block: a tap opens what is behind the figure.
    const click = (event: MouseEvent) => {
      if (
        pointer === 'mouse' ||
        (event.target as HTMLElement).closest(interactive)
      )
        return;
      const point = pointOf(event.target);
      if (point) drill(point);
    };
    const key = (event: KeyboardEvent) => {
      const current = range.current;
      if (
        !current ||
        (event.target as HTMLElement).closest('input,[role=dialog]')
      )
        return;
      if (event.key === 'Escape') {
        range.current = undefined;
        paint.current();
        return;
      }
      if (event.key === 'Enter' && event.target === root) {
        drill(current.focus);
        return;
      }
      const step = {
        ArrowUp: [-1, 0],
        ArrowDown: [1, 0],
        ArrowLeft: [0, -1],
        ArrowRight: [0, 1],
      }[event.key];
      if (!step) return;
      event.preventDefault();
      fill();
      const rows = trs();
      const keys = rows.map((tr) => tr.dataset.reportRow!);
      const cols = colsOf(rows[0]);
      const r = Math.min(
        keys.length - 1,
        Math.max(0, keys.indexOf(current.focus.row) + step[0]),
      );
      const c = Math.min(
        cols.length - 1,
        Math.max(0, cols.indexOf(current.focus.col) + step[1]),
      );
      const focus = { row: keys[r], col: cols[c] };
      range.current = {
        anchor: event.shiftKey ? current.anchor : focus,
        focus,
      };
      paint.current();
      rows[r]
        ?.querySelector(`:scope > td[data-column="${cols[c]}"]`)
        ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    };
    const copy = (event: ClipboardEvent) => {
      if (range.current) fill();
      const found = block();
      if (!found || (event.target as HTMLElement).closest?.('input,textarea'))
        return;
      const o = latest.current;
      const lines = new Map(o.rows.map((line) => [line.key, line]));
      const columns = found.cols.map((id) =>
        o.columns.find((c) => c.id === id)!,
      );
      const text = found.rows
        .map((tr) => {
          const line = lines.get(tr.dataset.reportRow!)!;
          return columns.map((column) => copied(column, line, o)).join('\t');
        })
        .join('\n');
      event.clipboardData?.setData('text/plain', text);
      event.preventDefault();
    };
    root.addEventListener('pointerdown', down);
    root.addEventListener('pointerover', move);
    window.addEventListener('pointerup', up);
    root.addEventListener('click', click);
    root.addEventListener('keydown', key);
    document.addEventListener('copy', copy);
    return () => {
      root.removeEventListener('pointerdown', down);
      root.removeEventListener('pointerover', move);
      window.removeEventListener('pointerup', up);
      root.removeEventListener('click', click);
      root.removeEventListener('keydown', key);
      document.removeEventListener('copy', copy);
    };
  }, [container]);

  // A sort, a filter or a page turn moves the cells: the marks follow the rows they were put on.
  useLayoutEffect(() => {
    if (range.current) paint.current();
  }, [options.rows, options.columns]);
}
