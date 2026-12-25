/**
 * "Chứng từ" of a record (mock `xem-don-ban-khac`): a strip of steps, one a kind of document, over the table of them
 * with their day, status and money. The money column shows only what the server sent: it sends none to someone who does
 * not see the price.
 */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { DocLines, type DocLineColumn } from '#components/document-form';
import type { RelatedItem } from '#components/record-page/model';
import { ShortTable } from '#components/short-form';
import { StatusBadge } from '#components/status-badge';
import { dayText } from '#lib/day-text';

import { formatAmount } from './form-model.js';

export interface LinkedRow {
  readonly id: string;
  readonly kind: string;
  readonly number: string;
  readonly path?: string;
  readonly date?: string | null;
  readonly status?: string;
  readonly amount?: string | null;
  /** A paper the person may not open: no row, no box, no count; only the sentence when nothing else is left. */
  readonly hidden?: boolean;
}

/** The documents of the page bundle as rows; `paths` names the screen of each type that has one. */
// eslint-disable-next-line react-refresh/only-export-components
export function linkedRows(
  items: readonly RelatedItem[],
  paths: Readonly<Record<string, string>>,
  t: (key: string, options?: Record<string, unknown>) => string,
): LinkedRow[] {
  return items.map((item, index) => {
    const path = item.forbidden || !item.id ? undefined : paths[item.type];
    return {
      id: item.id ? `${item.type}:${item.id}` : `${item.type}:hidden:${index}`,
      kind: t(item.typeTitle, { defaultValue: item.typeTitle }),
      number: item.number ?? '',
      path: path ? `${path}/${encodeURIComponent(item.id ?? '')}` : undefined,
      date: item.date,
      status: item.status
        ? t(`docs.statuses.${item.status}`, { defaultValue: item.status })
        : undefined,
      amount: item.amount,
      hidden: item.forbidden,
    };
  });
}

const LINK =
  'font-semibold text-primary underline-offset-4 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center';

export function LinkedDocuments({
  rows: all,
  empty,
  slot,
}: {
  readonly rows: readonly LinkedRow[];
  readonly empty: string;
  readonly slot: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const rows = all.filter((row) => !row.hidden);
  if (!rows.length)
    return (
      <p className='py-6 text-center text-13 text-muted-foreground'>
        {all.length ? t('recordPage.related.noneViewable') : empty}
      </p>
    );
  const money = (value: number): string =>
    formatAmount(String(Math.round(value * 100) / 100), i18n.language);
  const priced = rows.some((row) => row.amount != null);
  const steps = new Map<string, LinkedRow[]>();
  for (const row of rows)
    steps.set(row.kind, [...(steps.get(row.kind) ?? []), row]);
  // With one kind of paper the column would say the same word on every row.
  const mixed = steps.size > 1;
  const columns: DocLineColumn[] = [
    { key: 'paper', header: t('shortForms.view.paper'), role: 'name' },
    ...(mixed
      ? [
          {
            key: 'kind',
            header: t('shortForms.view.paperKind'),
            role: 'text' as const,
            width: '11rem',
            cardHidden: true,
          },
        ]
      : []),
    {
      key: 'date',
      header: t('shortForms.view.paperDate'),
      role: 'text',
      width: '8rem',
      cardHidden: true,
    },
    {
      key: 'status',
      header: t('shortForms.view.paperStatus'),
      role: 'text',
      width: '10rem',
      cardHidden: true,
    },
    ...(priced
      ? [
          {
            key: 'amount',
            header: t('shortForms.view.paperAmount'),
            role: 'amount' as const,
            width: '9rem',
          },
        ]
      : []),
  ];
  return (
    <div className='grid content-start gap-3' data-slot={slot}>
      <ul
        className='grid grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] gap-2'
        aria-label={t('shortForms.view.paper')}
      >
        {[...steps].map(([kind, of]) => {
          const last = of.at(-1);
          const total = of.every((row) => row.amount != null)
            ? of.reduce((sum, row) => sum + Number(row.amount), 0)
            : undefined;
          return (
            <li key={kind} className='grid gap-1 rounded-lg border p-3 text-13'>
              <span className='flex justify-between gap-2 text-muted-foreground'>
                <span>{kind}</span>
                <span className='font-semibold text-foreground'>
                  {of.length > 1
                    ? t('shortForms.view.paperCount', { count: of.length })
                    : of[0]?.number}
                </span>
              </span>
              <span className='flex justify-between gap-2'>
                <b className='text-15'>
                  {total === undefined ? (last?.status ?? '') : money(total)}
                </b>
                <span className='text-muted-foreground'>
                  {last?.date ? dayText(last.date) : ''}
                </span>
              </span>
            </li>
          );
        })}
      </ul>
      <ShortTable>
        <DocLines<LinkedRow>
          mode='view'
          short
          cardSub={(row) => ({
            text: [
              mixed ? row.kind : '',
              row.date ? dayText(row.date) : '',
              row.status ?? '',
            ]
              .filter(Boolean)
              .join(', '),
          })}
          tableId='record.linkedDocuments'
          rows={rows}
          columns={columns}
          renderCell={(row, column) =>
            column.key === 'paper' ? (
              row.path ? (
                <Link to={row.path} className={LINK}>
                  {row.number}
                </Link>
              ) : (
                <span className='font-semibold'>{row.number}</span>
              )
            ) : column.key === 'kind' ? (
              row.kind
            ) : column.key === 'date' ? (
              row.date ? (
                dayText(row.date)
              ) : (
                ''
              )
            ) : column.key === 'status' ? (
              row.status ? (
                // As wide as its words, at the left of the cell.
                <span className='flex'>
                  <StatusBadge size='sm'>{row.status}</StatusBadge>
                </span>
              ) : (
                ''
              )
            ) : row.amount != null ? (
              <b>{money(Number(row.amount))}</b>
            ) : (
              ''
            )
          }
          rowLabel={(_row, index) => String(index + 1)}
          rowTitle={(row) => row.number}
        />
      </ShortTable>
    </div>
  );
}
