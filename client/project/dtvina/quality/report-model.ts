import type { DefectReport } from '../../../../server/project/dtvina/quality/report.js';
import { monthsOf, type Span } from '../overview/model.js';
import { DEFECT_KINDS, type DefectKind } from './model.js';

export type ReportedDefect = DefectReport['defects'][number];

/** What the defects are told apart by. */
export const VIEWS = [
  'kind',
  'item',
  'operation',
  'customer',
  'month',
] as const;
export type View = (typeof VIEWS)[number];

/** What was pressed in a drawing: the table shows only these. An empty id stands for those of which it is not known. */
export interface Chosen {
  readonly by: View;
  readonly id: string;
}

export interface Tally {
  readonly id: string;
  readonly name: string;
  /** Pieces. */
  readonly qty: number;
}

/** Pieces of a defect. One that is late counts days, which never add up with pieces. */
export const piecesOf = ({
  kind,
  qty,
}: {
  readonly kind: DefectKind;
  readonly qty: number;
}): number => (kind === 'overdue' ? 0 : qty);

export const sumOf = (defects: readonly ReportedDefect[]): number =>
  defects.reduce((sum, one) => sum + piecesOf(one), 0);

/** The groups a defect is in: one, but for a work order that serves several customers no single one is to be named. */
export const SEVERAL = 'several';
function groupOf(
  defect: ReportedDefect,
  by: View,
): { readonly id: string; readonly name: string } {
  switch (by) {
    case 'kind':
      return { id: defect.kind, name: '' };
    case 'item':
      return { id: defect.itemId ?? '', name: defect.itemName };
    case 'operation':
      return { id: defect.operationId ?? '', name: defect.operationName };
    case 'month':
      return { id: (defect.inspectedOn ?? '').slice(0, 7), name: '' };
    case 'customer':
      return defect.customers.length > 1
        ? { id: SEVERAL, name: '' }
        : (defect.customers[0] ?? { id: '', name: '' });
  }
}

/** The pieces of each group, the most first; a group without a piece is left out. */
export function tally(
  defects: readonly ReportedDefect[],
  by: View,
): readonly Tally[] {
  const groups = new Map<string, Tally>();
  for (const defect of defects) {
    const { id, name } = groupOf(defect, by);
    groups.set(id, {
      id,
      name,
      qty: (groups.get(id)?.qty ?? 0) + piecesOf(defect),
    });
  }
  return [...groups.values()]
    .filter(({ qty }) => qty > 0)
    .sort((a, b) => b.qty - a.qty);
}

export interface ParetoRow extends Tally {
  readonly share: number;
  /** With those before it. */
  readonly upTo: number;
  /** Among the few that make up the first 80 percent: what to deal with first. */
  readonly first: boolean;
}

export function pareto(defects: readonly ReportedDefect[]): ParetoRow[] {
  const rows = tally(defects, 'kind');
  const all = rows.reduce((sum, { qty }) => sum + qty, 0);
  let before = 0;
  return rows.map((row) => {
    const first = before / all < 0.8;
    before += row.qty;
    return { ...row, share: row.qty / all, upTo: before / all, first };
  });
}

/** Every month of the period, also those without a defect. */
export function byMonth(
  defects: readonly ReportedDefect[],
  span: Span,
): readonly Tally[] {
  const found = new Map(
    tally(defects, 'month').map((one) => [one.id, one.qty]),
  );
  return monthsOf(span).map((month) => ({
    id: month,
    name: `${month.slice(5)}/${month.slice(0, 4)}`,
    qty: found.get(month) ?? 0,
  }));
}

export const picked = (
  defects: readonly ReportedDefect[],
  pick: Chosen | undefined,
): readonly ReportedDefect[] =>
  pick
    ? defects.filter((one) => groupOf(one, pick.by).id === pick.id)
    : defects;

export interface Totals {
  /** Inspections that found a defect. */
  readonly cases: number;
  readonly waiting: number;
  readonly pieces: number;
  /** Of the good pieces that came in and these; null while there are neither, or for who may not see finished goods. */
  readonly rate: number | null;
  /** Late ones, which have days in place of pieces. */
  readonly late: number;
}

export function totalsOf(report: DefectReport): Totals {
  const { defects, made } = report;
  const inspections = (rows: readonly ReportedDefect[]): number =>
    new Set(rows.map((one) => one.inspectionId)).size;
  const pieces = sumOf(defects);
  return {
    cases: inspections(defects),
    waiting: inspections(defects.filter((one) => one.waiting)),
    pieces,
    rate: made === null || made + pieces <= 0 ? null : pieces / (made + pieces),
    late: defects.filter((one) => one.kind === 'overdue').length,
  };
}

export const isKind = (id: string): id is DefectKind =>
  DEFECT_KINDS.some((kind) => kind === id);
