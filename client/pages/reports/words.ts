/** The words of one figure of a report and where it leads: shared by the table, the cards, the drawer, print and Excel. */
import { resolveDocumentLinks } from '#lib/document-links';
import { useCallback, useMemo } from 'react';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';
import type { Column, Formats, Line, Tone } from './model.js';
import type { TFunction } from './specs.js';

export type LinkTo = (link: { type: string; id: string }) => string | undefined;

/** The record behind a name or a number, only when this person may open it. */
export function useReportLinks(): LinkTo {
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey),
    [routes, denied],
  );
  return useCallback(
    ({ type, id }) => {
      if (!id) return undefined;
      // The two screens that take their record from the address, not from the path; their tabs need the same right.
      if (type === 'ledger')
        return `/sales/reports/customer-ledger?parties=${encodeURIComponent(id)}`;
      if (type === 'trace') {
        const [item = '', batch = ''] = id.split('/');
        return `/stock/trace?itemCode=${encodeURIComponent(item)}&batchNo=${encodeURIComponent(batch)}`;
      }
      return links.recordPath(type, id);
    },
    [links],
  );
}

export const TONE_TEXT: Record<Tone, string> = {
  bad: 'text-destructive',
  good: 'text-tone-green-foreground',
  warn: 'text-tone-orange-foreground',
  muted: 'text-muted-foreground',
  // Something saved but not sent: the same orange as the "Còn thiếu" board.
  draft: 'text-(--status-warning)',
};

/** A company as people say it: without "Công ty TNHH", "Công ty CP" and the like (the mock). The full name stays on hover. */
export const shortName = (name: string): string =>
  name.replace(
    /^công ty\s+(?:(?:trách nhiệm hữu hạn|tnhh)(?:\s+(?:một thành viên|mtv))?|cổ phần|cp)?\s*/iu,
    '',
  ) || name;
/** The columns that hold the name of a customer, a supplier or either. */
export const PARTY_COLUMNS = new Set(['customerName', 'supplierName', 'party']);

export const isFigure = (column: Column): boolean =>
  ['number', 'money', 'percent', 'change', 'days'].includes(column.kind);

/** The words of a cell; a zero is blank. */
export function cellText(
  column: Column,
  line: Line,
  t: TFunction,
  fmt: Formats,
): string {
  const own = column.text?.(line);
  if (own !== undefined) return own;
  const value = line.v[column.id];
  if (value === null || value === undefined || value === '') return '';
  if (column.kind === 'date') return fmt.date(String(value));
  if (typeof value !== 'number') return String(value);
  if (column.kind === 'change') {
    if (value === Number.MAX_SAFE_INTEGER) return t('reportsUi.change.new');
    if (value === -1) return t('reportsUi.change.gone');
    if (value === 0) return t('reportsUi.change.same');
    return `${value > 0 ? '+' : ''}${fmt.percent(value)}`;
  }
  if (value === 0)
    return column.zero || column.id === 'after' || column.id === 'closeQty'
      ? '0'
      : '';
  if (column.kind === 'money') return fmt.money(value);
  if (column.kind === 'percent') return fmt.percent(value);
  return fmt.number(value);
}
