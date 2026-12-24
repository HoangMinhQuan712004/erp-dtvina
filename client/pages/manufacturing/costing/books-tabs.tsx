import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { FileSpreadsheet } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { DocLines, type DocLineColumn } from '#components/document-form';
import type { RecordPageContextValue } from '#components/record-page/context';
import { saveBlob } from '#components/print/model';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { formatAmount, textOf } from '../../catalogs/form-model.js';
import { booksPath, FORM_CODES, useCostBooks } from './books-model.js';
import type { CostCard, CostLedger } from './model.js';

function Pills<T extends string>({
  items,
  value,
  onChange,
  label,
}: {
  readonly items: readonly { readonly key: T; readonly label: string }[];
  readonly value: T | undefined;
  readonly onChange: (key: T) => void;
  readonly label: string;
}): ReactElement {
  return (
    <div
      role='tablist'
      aria-label={label}
      className='flex max-w-full flex-wrap gap-1'
    >
      {items.map((item) => (
        <Button
          key={item.key}
          type='button'
          role='tab'
          aria-selected={item.key === value}
          variant={item.key === value ? 'secondary' : 'outline'}
          size='sm'
          className='pointer-coarse:min-h-11'
          onClick={() => onChange(item.key)}
        >
          {item.label}
        </Button>
      ))}
    </div>
  );
}

function useDownload(): (path: string, name: string) => Promise<void> {
  const api = useApiClient();
  const toaster = useToaster();
  const { t } = useTranslation();
  return async (path, name) => {
    try {
      const stream = await api.stream({ path });
      await saveBlob(await new Response(stream).blob(), name);
    } catch {
      toaster.show({
        type: 'error',
        title: t('manufacturingScreens.costing.books.downloadFailed'),
      });
    }
  };
}

interface CardLine {
  readonly id: string;
  readonly label: string;
  readonly row: CostCard['opening'];
  readonly strong: boolean;
  readonly unit?: boolean;
}

/** Thẻ giá thành: the four rows of the printed form, then the cost of one unit. */
export function CardsTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { books, loading } = useCostBooks(page);
  const download = useDownload();
  const [picked, setPicked] = useState<string>();
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.costing.books.${key}`, options);
  const money = (value: number): string =>
    formatAmount(String(Math.round(value)), i18n.language);
  if (loading && !books)
    return (
      <p className='px-6 py-4 text-sm text-muted-foreground'>
        {text('loading')}
      </p>
    );
  if (!books || books.cards.length === 0)
    return (
      <p className='m-4 rounded-lg border px-4 py-3 text-sm text-muted-foreground'>
        {text('noCards')}
      </p>
    );
  const key = (card: CostCard, at: number): string =>
    card.itemId ?? `order-${at}`;
  const cardsKeyed = books.cards.map((card, at) => ({
    card,
    key: key(card, at),
  }));
  const current = cardsKeyed.find((one) => one.key === picked) ?? cardsKeyed[0];
  const card = current.card;
  const unitOf = (figure: number): number =>
    card.completedQty > 0 ? figure / card.completedQty : 0;
  const lines: CardLine[] = [
    {
      id: 'opening',
      label: text('rows.opening'),
      row: card.opening,
      strong: false,
    },
    {
      id: 'incurred',
      label: text('rows.incurred'),
      row: card.incurred,
      strong: false,
    },
    { id: 'cost', label: text('rows.cost'), row: card.cost, strong: true },
    {
      id: 'ending',
      label: text('rows.ending'),
      row: card.ending,
      strong: false,
    },
    {
      id: 'unit',
      label: text('rows.unit'),
      row: {
        total: unitOf(card.cost.total),
        material: unitOf(card.cost.material),
        labor: unitOf(card.cost.labor),
        overhead: unitOf(card.cost.overhead),
      },
      strong: true,
      unit: true,
    },
  ];
  const columns: DocLineColumn[] = [
    {
      key: 'label',
      header: text('columns.target'),
      role: 'name',
      width: 'minmax(12rem,1fr)',
      keepFloor: true,
    },
    ...(['total', 'material', 'labor', 'overhead'] as const).map(
      (name): DocLineColumn => ({
        key: name,
        header: text(`columns.${name}`),
        role: 'amount',
        width: 'minmax(7rem,10rem)',
        card: 'pair',
        wrapHeader: true,
      }),
    ),
  ];
  const month = `${books.to.slice(5, 7)}/${books.to.slice(0, 4)}`;
  return (
    <div data-slot='costing-cards' className='grid min-w-0 gap-3 py-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='text-[0.9375rem] font-semibold'>
          {text('cardTitle', { code: FORM_CODES[books.framework].card })}
        </h2>
        <div className='flex flex-wrap items-center gap-2'>
          {cardsKeyed.length > 1 ? (
            <Pills
              label={text('pickCard')}
              items={cardsKeyed.map((one) => ({
                key: one.key,
                label: one.card.itemName || text('noItem'),
              }))}
              value={current.key}
              onChange={setPicked}
            />
          ) : null}
          <Button
            type='button'
            variant='outline'
            size='sm'
            className='pointer-coarse:min-h-11'
            onClick={() =>
              void download(
                `${booksPath(page).split('?')[0]}/cards.xlsx${card.itemId ? `?item=${encodeURIComponent(card.itemId)}` : ''}`,
                `${FORM_CODES[books.framework].card}.xlsx`,
              )
            }
          >
            <FileSpreadsheet data-icon='inline-start' aria-hidden />
            {text('export')}
          </Button>
        </div>
      </div>
      <p className='text-13 text-muted-foreground'>
        {text('cardNote', {
          item: card.itemName,
          month,
          orders: card.orders.map((order) => order.number).join(', '),
          qty: formatAmount(String(card.completedQty), i18n.language),
        })}
      </p>
      <DocLines<CardLine>
        mode='view'
        tableId={`documents.productionCosting.card.${books.framework}`}
        rows={lines}
        columns={columns}
        renderCell={(row, column) =>
          column.key === 'label' ? (
            <span
              className={`flex min-h-8 items-center ${row.strong ? 'font-semibold' : ''}`}
            >
              {row.label}
            </span>
          ) : (
            <span
              className={`flex min-h-8 w-full items-center justify-end tabular-nums ${row.strong ? 'font-semibold' : ''}`}
              data-cell={`${row.id}-${column.key}`}
            >
              {money(row.row[column.key as keyof CostCard['opening']])}
            </span>
          )
        }
        cellDeps={[t, i18n.language, card]}
        // The label already carries the form's own number ("1. Chi phí SXKD dở dang đầu kỳ"): no second one; the card's main figure is the
        // total, the three cost elements stand under it as label left, value right.
        rowLabel={() => ''}
        rowTitle={(row) => row.label}
        cardMain={(row) => (
          <span className='tabular-nums' data-cell={`${row.id}-total`}>
            {money(row.row.total)}
          </span>
        )}
        cardBody={(row) => (
          <dl className='grid gap-1 text-sm'>
            {(['material', 'labor', 'overhead'] as const).map((key) => (
              <div
                key={key}
                className='flex items-baseline justify-between gap-3'
              >
                <dt className='text-muted-foreground'>
                  {text(`columns.${key}`)}
                </dt>
                <dd className='tabular-nums'>{money(row.row[key])}</dd>
              </div>
            ))}
          </dl>
        )}
      />
      <p className='text-12 text-muted-foreground'>{text('cardFormula')}</p>
    </div>
  );
}

interface LedgerRow {
  readonly id: string;
  readonly date: string;
  readonly number: string;
  readonly text: string;
  readonly contra: string;
  readonly debit: number | null;
  readonly credit: number | null;
  readonly strong: boolean;
}

/** Sổ chi phí: the entries of one account in the period, opening and closing balance around them. */
export function LedgerTab({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { books } = useCostBooks(page);
  const download = useDownload();
  const [picked, setPicked] = useState<string>();
  const text = (key: string, options?: Record<string, unknown>): string =>
    t(`manufacturingScreens.costing.books.${key}`, options);
  const account = picked ?? books?.accounts[0]?.number;
  const base = booksPath(page).split('?')[0];
  const answer = useListData<{ data: CostLedger }>(
    `${base}/ledger?account=${encodeURIComponent(account ?? '')}&v=${encodeURIComponent(
      textOf(page.bundle.record.updatedAt) + textOf(page.bundle.record.status),
    )}`,
    { active: !!account },
  );
  if (!books)
    return (
      <p className='px-6 py-4 text-sm text-muted-foreground'>
        {text('loading')}
      </p>
    );
  const ledger = answer.data?.data;
  const money = (value: number): string =>
    formatAmount(String(Math.round(value)), i18n.language);
  const rows: LedgerRow[] = ledger
    ? [
        {
          id: 'opening',
          date: '',
          number: '',
          text: text('ledger.opening'),
          contra: '',
          debit: ledger.opening > 0 ? ledger.opening : null,
          credit: ledger.opening < 0 ? -ledger.opening : null,
          strong: true,
        },
        ...ledger.lines.map((line, at) => ({
          id: `${line.voucherNo}-${at}`,
          date: dayText(line.postingDate),
          number: line.voucherNumber,
          text: line.remarks || line.voucherType,
          contra: line.contra,
          debit: line.debit > 0 ? line.debit : null,
          credit: line.credit > 0 ? line.credit : null,
          strong: false,
        })),
        {
          id: 'total',
          date: '',
          number: '',
          text: text('ledger.total'),
          contra: '',
          debit: ledger.debit,
          credit: ledger.credit,
          strong: true,
        },
        {
          id: 'closing',
          date: '',
          number: '',
          text: text('ledger.closing'),
          contra: '',
          debit: ledger.closing > 0 ? ledger.closing : null,
          credit: ledger.closing < 0 ? -ledger.closing : null,
          strong: true,
        },
      ]
    : [];
  const columns: DocLineColumn[] = [
    {
      key: 'date',
      header: text('columns.date'),
      role: 'text',
      width: '6.5rem',
      card: 'pair',
    },
    {
      key: 'number',
      header: text('columns.voucher'),
      role: 'text',
      width: 'minmax(6.5rem,9rem)',
      card: 'pair',
    },
    {
      key: 'text',
      header: text('columns.text'),
      role: 'name',
      width: 'minmax(9rem,1fr)',
      keepFloor: true,
    },
    {
      key: 'contra',
      header: text('columns.contra'),
      role: 'text',
      width: '5.5rem',
      card: 'pair',
      wrapHeader: true,
    },
    {
      key: 'debit',
      header: text('columns.debit'),
      role: 'amount',
      width: 'minmax(6rem,8rem)',
      card: 'pair',
    },
    {
      key: 'credit',
      header: text('columns.credit'),
      role: 'amount',
      width: 'minmax(6rem,8rem)',
      card: 'pair',
    },
  ];
  return (
    <div data-slot='costing-ledger' className='grid min-w-0 gap-3 py-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <h2 className='text-[0.9375rem] font-semibold'>
          {text('ledgerTitle', { code: FORM_CODES[books.framework].ledger })}
        </h2>
        <div className='flex flex-wrap items-center gap-2'>
          <Pills
            label={text('pickAccount')}
            items={books.accounts.map((one) => ({
              key: one.number,
              label: one.number,
            }))}
            value={account}
            onChange={setPicked}
          />
          <Button
            type='button'
            variant='outline'
            size='sm'
            className='pointer-coarse:min-h-11'
            disabled={!account}
            onClick={() =>
              void download(
                `${base}/ledger.xlsx?account=${encodeURIComponent(account ?? '')}`,
                `${FORM_CODES[books.framework].ledger}-${account}.xlsx`,
              )
            }
          >
            <FileSpreadsheet data-icon='inline-start' aria-hidden />
            {text('export')}
          </Button>
        </div>
      </div>
      {ledger ? (
        <p className='text-13 text-muted-foreground'>
          {text('ledgerNote', {
            account: ledger.account,
            name: ledger.accountName,
          })}
        </p>
      ) : null}
      <DocLines<LedgerRow>
        mode='view'
        tableId={`documents.productionCosting.ledger.${books.framework}`}
        rows={rows}
        columns={columns}
        renderCell={(row, column) => {
          if (column.key === 'debit' || column.key === 'credit') {
            const value = row[column.key];
            return (
              <span
                className={`flex min-h-8 w-full items-center justify-end tabular-nums ${row.strong ? 'font-semibold' : ''}`}
              >
                {value === null ? '' : money(value)}
              </span>
            );
          }
          // Same height and centring as the amount cells, so a line's text stands level with its figures.
          return (
            <span
              className={`flex min-h-8 items-center ${row.strong ? 'font-semibold' : ''}`}
            >
              {row[column.key as 'date' | 'number' | 'text' | 'contra']}
            </span>
          );
        }}
        cellDeps={[t, i18n.language, ledger]}
        rowLabel={(_row, index) => String(index + 1)}
        rowTitle={(row) => row.text}
      />
    </div>
  );
}
