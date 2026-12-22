import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, Info } from 'lucide-react';
import { useEffect, useId, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocLines,
  DocumentFrame,
  DocView,
  DOC_INVALID_CLASS,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import { FigureRow, PropertyGroup } from '#components/record-frame/groups';
import { TimeInput } from '#components/time-input';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { useFeatureOff } from '#lib/features';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import {
  formatAmount,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { numberOf } from '../model.js';
import { useMoney, usePurchaseDefaults } from '../shared-hooks.js';
import {
  INVOICE_PATH,
  REASONS,
  typedRows,
  useReturnPreview,
  type Preview,
  type ReturnSource,
  type SourceLine,
} from './model.js';
import { useSerialTracked } from '../../stock/use-serial-tracked.js';
import { SerialCell } from '../../stock/trace/serial-cell.js';
import { returnFacts } from './facts.js';

export interface ReturnBar {
  readonly onSave: () => void;
  readonly busy: boolean;
  readonly edited: number;
  readonly onDiscard: () => void;
  readonly pageSaves?: boolean;
  readonly send?: {
    readonly label: string;
    readonly onSelect: () => void;
    readonly disabled?: boolean;
  };
}

/** "Trả xong, đơn còn thiếu": what the order waits for once these goods are back. */
function ShortAfter({
  line,
  unit,
  refused,
}: {
  readonly line: Preview['lines'][number] | undefined;
  readonly unit: string;
  readonly refused: boolean;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  if (refused)
    return (
      <span className='text-muted-foreground'>
        {t('purchasingReturns.form.notWorked')}
      </span>
    );
  if (!line || line.orderShortAfter === null) return null;
  const figure = (value: number): string =>
    formatAmount(String(value), i18n.language);
  if (line.orderShortAfter <= 0)
    return (
      <span className='font-medium text-tone-green-foreground'>
        {t('purchasingReturns.form.full')}
      </span>
    );
  const before = line.orderShortBefore ?? 0;
  return (
    <span className='flex flex-col items-end'>
      <span className='font-semibold text-destructive tabular-nums'>
        {`${figure(line.orderShortAfter)} ${unit}`}
      </span>
      <span className='text-right text-12 whitespace-normal text-muted-foreground'>
        {before > 0
          ? t('purchasingReturns.form.beforeShort', {
              qty: `${figure(before)} ${unit}`,
            })
          : t('purchasingReturns.form.beforeFull')}
      </span>
    </span>
  );
}

/** The money of the return in the side column: what is owed before, what comes off, what is left. */
function DraftMoney({
  source,
  preview,
  refused,
  supplierBills,
}: {
  readonly source: ReturnSource;
  readonly preview: Preview | undefined;
  /** Refused: nothing is worked out. */
  readonly refused: boolean;
  readonly supplierBills: boolean;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const { companyCurrency } = usePurchaseDefaults();
  const withUnit = useMoney(source.currency, companyCurrency);
  if (source.owed === null) return null;
  const money = preview?.money;
  const figure = (value: number): string =>
    formatAmount(String(value), i18n.language);
  const wait = (
    <span className='text-muted-foreground'>
      {t('purchasingReturns.form.notWorked')}
    </span>
  );
  const show = (value: number | undefined, sign = ''): ReactNode =>
    refused || value === undefined ? wait : value === 0 ? figure(0) : `${sign}${figure(value)}`;
  const big = (value: number | undefined): ReactNode =>
    refused || value === undefined ? wait : withUnit(value);
  if (source.paid)
    return (
      <PropertyGroup
        title={t('purchasingReturns.form.owedBackTitle', {
          supplier: source.supplierName ?? '',
        })}
      >
        <FigureRow
          label={t('purchasingReturns.money.goods')}
          value={show(money?.goods)}
        />
        {money && money.tax - money.taxLater > 0 ? (
          <FigureRow
            label={t('purchasingReturns.money.tax')}
            value={show(money.tax - money.taxLater)}
          />
        ) : null}
        <FigureRow
          big
          label={t('purchasingReturns.money.owedBack')}
          value={big(money?.owedBack)}
        />
        <p className='text-12 text-muted-foreground'>
          {t('purchasingReturns.form.owedBackNote')}
        </p>
      </PropertyGroup>
    );
  const receipt = source.type === 'purchaseReceipt';
  return (
    <PropertyGroup
      title={
        receipt
          ? t('purchasingReturns.form.receiptDebt')
          : t('purchasingReturns.form.invoiceDebt', {
              number: source.billNo || source.number || '',
            })
      }
    >
      <FigureRow
        label={t('purchasingReturns.money.before')}
        value={figure(source.owed)}
      />
      <FigureRow
        label={t('purchasingReturns.money.goods')}
        value={show(money?.goods, '−')}
      />
      {!receipt && money && money.tax - money.taxLater > 0 ? (
        <FigureRow
          label={t('purchasingReturns.money.tax')}
          value={show(money.tax - money.taxLater, '−')}
        />
      ) : null}
      <FigureRow
        big
        label={t('purchasingReturns.money.left')}
        value={big(money?.left)}
      />
      {money && money.owedBack > 0 && !refused ? (
        <FigureRow
          label={t('purchasingReturns.money.owedBack')}
          value={figure(money.owedBack)}
        />
      ) : null}
      {receipt ? (
        <p className='text-12 text-muted-foreground'>
          {t('purchasingReturns.form.receiptNote')}
        </p>
      ) : supplierBills && money && money.taxLater > 0 ? (
        <p className='text-12 text-muted-foreground'>
          {t('purchasingReturns.form.taxLater', {
            amount: withUnit(money.taxLater),
          })}
        </p>
      ) : null}
    </PropertyGroup>
  );
}

/**
 * The draft of a return (mock `tra-hang.html`): the same form for a new one and a saved one. Every figure comes from
 * `purchasing/returns/preview`; the screen adds nothing up.
 */
export function ReturnForm({
  source,
  draft,
  onChange,
  problems,
  bar,
  idPrefix,
  onRefused,
}: {
  readonly source: ReturnSource;
  readonly draft: CatalogDraft;
  /** Absent: the person may not change it. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly bar?: ReturnBar;
  readonly idPrefix: string;
  /** Told when what is typed cannot be saved, so "Xác nhận" of a new return locks. */
  readonly onRefused?: (refused: boolean) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const oneDate = useFeatureOff('fullEntry');
  const listId = useId();
  const { preview } = useReturnPreview(source, draft);
  const items = draft.lines.items ?? [];
  const typed = typedRows(draft);
  const { values } = draft;
  const { companyCurrency } = usePurchaseDefaults();
  const withUnit = useMoney(source.currency, companyCurrency);
  const figure = (value: number | string): string =>
    formatAmount(String(value), i18n.language);
  const sourceOf = (row: LineDraft): SourceLine =>
    source.lines.find((line) => line.sourceLineId === row.key)!;
  const unitName = (row: LineDraft): string => sourceOf(row)?.uomName ?? '';

  const setValue = (name: string, value: string): void => {
    onChange?.({ ...draft, values: { ...draft.values, [name]: value } });
  };
  const setCell = (key: string, name: string, value: string): void => {
    onChange?.({
      ...draft,
      lines: {
        ...draft.lines,
        items: items.map((row) =>
          row.key === key
            ? { ...row, values: { ...row.values, [name]: value } }
            : row,
        ),
      },
    });
  };

  // A refusal of the preview stands at the cell it names. Nothing typed yet is not a mistake to report.
  const refusal =
    preview?.error && preview.error.reason !== 'PURCHASING_RETURN_EMPTY'
      ? preview.error
      : undefined;
  const at = /^lines\.items\.(\d+)\./u.exec(refusal?.field ?? '');
  const refusedRow = at ? typed[Number(at[1])] : undefined;
  // The server's sentence names the stock left; when the limit is what was received, that half would mislead.
  const receivedOnly =
    refusal?.reason === 'PURCHASING_RETURN_OVER' &&
    refusal.metadata.onHand !== null &&
    numberOf(refusal.metadata.onHand) >= numberOf(refusal.metadata.received);
  const refusedText = refusal
    ? t(
        receivedOnly
          ? 'purchasingReturns.form.overReceived'
          : `docs.errors.${refusal.reason}`,
        {
          ...refusal.metadata,
          defaultValue: t('purchasingReturns.form.cannot'),
        },
      )
    : '';
  const offered = numberOf(refusal?.metadata.qty);
  const isRefused = Boolean(refusal);
  useEffect(() => onRefused?.(isRefused), [isRefused, onRefused]);

  const rowErrors: Record<string, string> = {};
  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const match = /^lines\.items\.(\d+)\.(.+)$/u.exec(path);
    const row = match ? items[Number(match[1])] : undefined;
    if (row) rowErrors[row.key] = message;
    return {
      field: row?.key ?? path,
      label: row
        ? `${sourceOf(row)?.itemName ?? ''}: ${message}`
        : `${t(`purchasingReturns.fields.${path}`, { defaultValue: path })}: ${message}`,
    };
  });

  // K57b: an item kept by serial names which numbers go back (they come out of the warehouse like an issue).
  const serialItems = useSerialTracked(items.map((row) => row.values.itemCode ?? ''));
  const serialCell = (row: LineDraft): ReactNode => {
    const code = row.values.itemCode ?? '';
    if (!serialItems.has(code) || !(numberOf(row.values.qty) > 0))
      return <span className='text-muted-foreground'>-</span>;
    return (
      <SerialCell
        itemCode={code}
        warehouse={sourceOf(row).warehouse ?? ''}
        qty={numberOf(row.values.qty)}
        value={row.values.serialNo ?? ''}
        onChange={(next) => setCell(row.key, 'serialNo', next)}
        receives={false}
        invalid={Boolean(rowErrors[row.key])}
        editable={Boolean(onChange)}
      />
    );
  };

  const columns: DocLineColumn[] = [
    {
      key: 'item',
      header: t('purchasingReturns.form.item'),
      role: 'name',
    },
    {
      key: 'returnable',
      header: t('purchasingReturns.form.returnable'),
      role: 'amount',
      width: '6rem',
    },
    {
      key: 'qty',
      header: t('purchasingReturns.form.qty'),
      role: 'quantity',
      width: '6rem',
      required: true,
    },
    { key: 'uom', header: t('k57b.unitColumn'), role: 'text', width: '4.5rem' },
    {
      key: 'returnReason',
      header: t('purchasingReturns.form.reason'),
      // A 'text' column is at least 11rem, which pushes the last column out of the drawer at 1440.
      role: 'rate',
      width: '9rem',
      required: true,
    },
    ...(serialItems.size
      ? [
          {
            key: 'serial',
            header: t('k57b.serialCell.header'),
            role: 'rate' as const,
            width: '8rem',
          },
        ]
      : []),
    // Without an order behind the source nothing can be short of it.
    ...(source.orders.length
      ? [
          {
            key: 'after',
            header: t('purchasingReturns.form.after'),
            role: 'amount' as const,
            width: '6.5rem',
            wrapHeader: true,
          },
        ]
      : []),
  ];

  const qtyCell = (row: LineDraft, inCard = false): ReactNode => {
    const label = `${t('purchasingReturns.form.qty')}: ${sourceOf(row).itemName ?? ''}`;
    return (
      <div
        className='flex w-full items-center justify-end gap-1.5 in-data-[card-role]:justify-start'
        data-doc-field={row.key}
      >
        <NumberCell
          value={row.values.qty ?? ''}
          onChange={(next) => setCell(row.key, 'qty', next)}
          unit='number'
          column='qty'
          label={label}
          placeholder='0'
          readOnly={!onChange}
          invalid={refusedRow?.key === row.key || Boolean(rowErrors[row.key])}
          className='w-20 min-w-0 in-data-[layout=card]:w-auto in-data-[layout=card]:flex-1 pointer-coarse:h-11'
        />
        {/* Owner 2026-12-19 (record-layout.md 22b): a table has the unit in its own column; only a phone card keeps it after the number. */}
        {inCard ? (
          <span className='shrink-0 text-13 text-muted-foreground'>
            {unitName(row)}
          </span>
        ) : null}
      </div>
    );
  };
  // Asked only of a line something is returned on, as the server asks.
  const reasonCell = (row: LineDraft): ReactNode =>
    numberOf(row.values.qty) > 0 ? (
      <Input
        list={listId}
        value={row.values.returnReason ?? ''}
        onChange={(event) =>
          setCell(row.key, 'returnReason', event.target.value)
        }
        disabled={!onChange}
        maxLength={140}
        aria-label={`${t('purchasingReturns.form.reason')}: ${sourceOf(row).itemName ?? ''}`}
        placeholder={t('purchasingReturns.form.reasonHint')}
        className='w-full min-w-0 text-left pointer-coarse:h-11'
      />
    ) : null;
  const afterCell = (row: LineDraft): ReactNode => (
    <ShortAfter
      line={preview?.lines.find((line) => line.sourceLineId === row.key)}
      unit={unitName(row)}
      refused={refusedRow?.key === row.key}
    />
  );
  const returnableText = (row: LineDraft): string =>
    `${figure(sourceOf(row).returnable)} ${unitName(row)}`;
  const receivedText = (row: LineDraft): string =>
    t('purchasingReturns.form.received', {
      qty: `${figure(sourceOf(row).received)} ${unitName(row)}`,
    });

  const renderCell = (row: LineDraft, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'item':
        return (
          <span className='font-medium break-words'>
            {sourceOf(row).itemName}
          </span>
        );
      case 'returnable':
        return (
          <span className='tabular-nums' title={receivedText(row)}>
            {figure(sourceOf(row).returnable)}
          </span>
        );
      case 'qty':
        return qtyCell(row);
      case 'uom':
        return <span className='text-muted-foreground'>{unitName(row)}</span>;
      case 'returnReason':
        return reasonCell(row);
      case 'serial':
        return serialCell(row);
      default:
        return afterCell(row);
    }
  };

  const card = (row: LineDraft): ReactNode => {
    const line = preview?.lines.find((one) => one.sourceLineId === row.key);
    return (
      <div className='grid gap-2 text-13'>
        <div className='flex flex-wrap justify-between gap-x-3 text-muted-foreground tabular-nums'>
          <span>
            {t('purchasingReturns.form.returnableOf', {
              qty: returnableText(row),
            })}
          </span>
          <span>{receivedText(row)}</span>
        </div>
        <div className='grid grid-cols-2 gap-2'>
          <div className='min-w-0'>
            <div className='mb-1 text-12 text-muted-foreground'>
              {t('purchasingReturns.form.qty')}
            </div>
            {qtyCell(row, true)}
          </div>
          {numberOf(row.values.qty) > 0 ? (
            <div className='min-w-0'>
              <div className='mb-1 text-12 text-muted-foreground'>
                {t('purchasingReturns.form.reason')}
              </div>
              {reasonCell(row)}
            </div>
          ) : null}
        </div>
        {serialItems.has(row.values.itemCode ?? '') && numberOf(row.values.qty) > 0 ? (
          <div className='min-w-0'>
            <div className='mb-1 text-12 text-muted-foreground'>
              {t('k57b.serialCell.header')}
            </div>
            {serialCell(row)}
          </div>
        ) : null}
        {line?.orderShortAfter && refusedRow?.key !== row.key ? (
          <div className='flex justify-between gap-x-3'>
            <span className='text-muted-foreground'>
              {t('purchasingReturns.form.after')}
            </span>
            <span className='font-semibold text-destructive tabular-nums'>
              {`${figure(line.orderShortAfter)} ${unitName(row)}`}
            </span>
          </div>
        ) : null}
      </div>
    );
  };

  const field = (
    name: string,
    node: ReactNode,
    options: { required?: boolean } = {},
  ): ReactElement => (
    <DocField
      name={name}
      label={t(`purchasingReturns.fields.${name}`)}
      required={options.required}
      error={problems[name]}
      htmlFor={`${idPrefix}-${name}`}
    >
      {node}
    </DocField>
  );
  const textInput = (name: string, placeholder?: string): ReactElement => (
    <Input
      id={`${idPrefix}-${name}`}
      value={values[name] ?? ''}
      onChange={(event) => setValue(name, event.target.value)}
      disabled={!onChange}
      maxLength={140}
      placeholder={placeholder}
      aria-invalid={Boolean(problems[name]) || undefined}
      className='w-full min-w-0 pointer-coarse:h-11'
    />
  );
  const dateInput = (name: string, clearable = false): ReactElement => (
    <DatePicker
      id={`${idPrefix}-${name}`}
      label={t(`purchasingReturns.fields.${name}`)}
      value={values[name] ?? ''}
      onChange={(next) => setValue(name, next)}
      disabled={!onChange}
      clearable={clearable}
      className={cn('w-full min-w-0', problems[name] && DOC_INVALID_CLASS)}
    />
  );

  const supplierBills = values.adjustmentBy !== 'buyer';
  const money = preview?.money;
  const billChoice = (by: 'supplier' | 'buyer'): ReactElement => {
    const chosen = supplierBills === (by === 'supplier');
    const about =
      by === 'buyer'
        ? t('purchasingReturns.bill.buyerNote')
        : values.billNo
          ? t('purchasingReturns.bill.received')
          : money && !refusal
            ? t('purchasingReturns.bill.later', {
                goods: withUnit(money.goods),
                tax: withUnit(money.taxLater),
              })
            : t('purchasingReturns.bill.laterPlain');
    return (
      <label
        data-choice={by}
        className={cn(
          'flex cursor-pointer items-start gap-2 rounded-md border bg-card p-2.5 pointer-coarse:min-h-11',
          chosen && 'border-primary ring-1 ring-primary',
        )}
      >
        <input
          type='radio'
          name={`${idPrefix}-adjustmentBy`}
          className='mt-1'
          checked={chosen}
          disabled={!onChange}
          onChange={() => setValue('adjustmentBy', by)}
        />
        <span className='grid gap-0.5'>
          <span className='text-13 font-semibold'>
            {t(`purchasingReturns.bill.${by}`)}
          </span>
          <span className='text-12 text-muted-foreground'>{about}</span>
        </span>
      </label>
    );
  };

  const lines = (
    <div className='grid min-w-0 gap-3'>
      {refusal ? (
        <div
          role='alert'
          data-slot='return-refused'
          className='flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-13'
        >
          <CircleAlert aria-hidden className='size-4 text-destructive' />
          <p className='min-w-0 flex-1'>{refusedText}</p>
          {onChange &&
          refusedRow &&
          refusal.reason === 'PURCHASING_RETURN_OVER' &&
          offered > 0 ? (
            <Button
              type='button'
              size='sm'
              variant='outline'
              className='pointer-coarse:min-h-11'
              onClick={() => setCell(refusedRow.key, 'qty', String(offered))}
            >
              {t('purchasingReturns.form.take', {
                qty: `${figure(offered)} ${unitName(refusedRow)}`,
              })}
            </Button>
          ) : null}
        </div>
      ) : source.draftInvoices.length ? (
        <div
          data-slot='return-draft-invoice'
          className='flex gap-2 rounded-lg border px-3 py-2 text-13'
        >
          <Info aria-hidden className='mt-0.5 size-4 shrink-0 text-primary' />
          <p>
            {t('purchasingReturns.form.draftInvoice')}{' '}
            {source.draftInvoices.map((invoice) => (
              <Link
                key={invoice.id}
                to={`${INVOICE_PATH}/${encodeURIComponent(invoice.id)}`}
                className='mr-1 font-medium text-primary underline-offset-4 hover:underline'
              >
                {invoice.number ?? t('purchasingReturns.draftNumber')}
              </Link>
            ))}
            {t('purchasingReturns.form.draftInvoiceAfter')}
          </p>
        </div>
      ) : null}
      <datalist id={listId}>
        {REASONS.map((reason) => (
          <option
            key={reason}
            value={t(`purchasingReturns.reasons.${reason}`)}
          />
        ))}
      </datalist>
      <DocLines<LineDraft & { readonly id: string }>
        mode='edit'
        tableId='purchasing.returnLines'
        rows={items.map((row) => ({ ...row, id: row.key }))}
        columns={columns}
        rowErrors={rowErrors}
        renderCell={(row, column, _index, layout) =>
          layout === 'card' && column.key === 'item' ? (
            <span className='text-14 font-semibold break-words'>
              {sourceOf(row).itemName}
            </span>
          ) : (
            renderCell(row, column)
          )
        }
        cardBody={(row) => card(row)}
        cellDeps={[t, i18n.language, draft, preview, problems, onChange]}
        rowLabel={(_row, index) =>
          t('purchasingScreens.rowLabel', { number: index + 1 })
        }
        rowTitle={(row) => sourceOf(row).itemName ?? ''}
      />
      {source.type === 'purchaseInvoice' ? (
        <fieldset data-slot='return-bill' className='grid gap-3 pt-2'>
          <legend className='mb-2 text-14 font-semibold'>
            {t('purchasingReturns.bill.title')}
          </legend>
          <div className='grid gap-2 @min-[40rem]/doc:grid-cols-2'>
            {billChoice('supplier')}
            {billChoice('buyer')}
          </div>
          <div className={BAND_FRAME}>
            <div className={BAND_ROW}>
              {field(
                'billNo',
                textInput('billNo', t('purchasingReturns.bill.none')),
              )}
              {oneDate
                ? null
                : field('billDate', dateInput('billDate', true))}
            </div>
          </div>
        </fieldset>
      ) : null}
    </div>
  );

  const top = (
    <div className='grid min-w-0 gap-3'>
      <DocView
        facts
        meta={returnFacts(t, {
          type: source.type,
          supplierName: source.supplierName,
          source,
          orders: source.orders,
          warehouses: source.lines.map((line) => line.warehouseName),
        })}
      />
      <div data-slot='return-fields' className={BAND_FRAME}>
        <div
          className={cn(
            BAND_ROW,
            '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2',
          )}
        >
          {field('postingDate', dateInput('postingDate'), { required: true })}
          {field(
            'postingTime',
            <TimeInput
              label={t('purchasingReturns.fields.postingTime')}
              value={values.postingTime ?? ''}
              onChange={(next) =>
                onChange?.({
                  ...draft,
                  values: {
                    ...draft.values,
                    postingTime: next,
                    setPostingTime: 'true',
                  },
                })
              }
              disabled={!onChange}
              className='w-full min-w-0'
            />,
            { required: true },
          )}
          {field('returnDocumentNo', textInput('returnDocumentNo'))}
          {field('collectedBy', textInput('collectedBy'))}
        </div>
      </div>
    </div>
  );

  return (
    <DocumentFrame
      summary={[source.supplierName ?? ''].filter(Boolean)}
      strip={<DocErrorStrip errors={errors} />}
      top={top}
      lines={lines}
      totals={
        source.owed === null ? undefined : (
          <DraftMoney
            source={source}
            preview={preview}
            refused={Boolean(refusal)}
            supplierBills={supplierBills}
          />
        )
      }
      totalsWide
      placement='page'
      bar={
        bar ? (
          <DocBar
            shortcuts={!bar.pageSaves}
            edited={bar.edited}
            errors={errors.length}
            onDiscard={bar.onDiscard}
            discardOnPhone
            send={bar.send}
            busy={bar.busy}
            summary={t('purchasingReturns.form.count', {
              count: typed.length,
            })}
            primary={{
              label: t('purchasingScreens.saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : undefined
      }
    />
  );
}
