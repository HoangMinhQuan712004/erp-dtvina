import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import { useId, type ReactElement, type ReactNode } from 'react';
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
  type DocMetaItem,
} from '#components/document-form';
import { FigureRow, PropertyGroup } from '#components/record-frame/groups';
import { Input } from '#components/ui/input';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import {
  formatAmount,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import {
  numberOf,
  recordPath,
  REASONS,
  soldOf,
  typedRows,
  type ReturnSource,
  type SourceLine,
} from './model.js';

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

const LINK_CLASS =
  'font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5';

/**
 * The draft of a sales return (mocks `phieu-giao-phieu-tra`, `hoa-don-hoa-don-tra`): a delivery note that takes goods back, or an
 * invoice that returns goods or lowers a price. The person types positive numbers, the quantity box starts at 0; the server stores
 * them negative and copies price, tax and cost from the source. Money shown here is `Σ số lượng x giá` before tax: the books are
 * the server's, read on the saved document.
 */
export function SalesReturnForm({
  source,
  draft,
  onChange,
  problems,
  bar,
  idPrefix,
}: {
  readonly source: ReturnSource;
  readonly draft: CatalogDraft;
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly bar?: ReturnBar;
  readonly idPrefix: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const listId = useId();
  const items = draft.lines.items ?? [];
  const { values } = draft;
  const note = source.type === 'deliveryNote';
  const discount = !note && values.returnKind === 'discount';
  const typed = typedRows(draft);
  const prices = source.lines.some((line) => line.rate !== undefined);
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

  const rowErrors: Record<string, string> = {};
  const errors: DocError[] = Object.entries(problems).map(([path, message]) => {
    const match = /^lines\.items\.(\d+)\.(.+)$/u.exec(path);
    const row = match ? items[Number(match[1])] : undefined;
    if (row) rowErrors[row.key] = message;
    return {
      field: row?.key ?? path,
      label: row
        ? `${sourceOf(row)?.itemName ?? ''}: ${message}`
        : `${t(`sales.returns.fields.${path}`, { defaultValue: path })}: ${message}`,
    };
  });

  // What goes back, before tax: a note at its source price, an invoice at its source price or the typed reduction.
  const goods = typed.reduce(
    (sum, row) =>
      sum +
      (discount
        ? numberOf(row.values.amount)
        : numberOf(row.values.qty) * (sourceOf(row).rate ?? 0)),
    0,
  );

  const left = (row: LineDraft): number => sourceOf(row).remaining;
  const columns: DocLineColumn[] = [
    { key: 'item', header: t('sales.returns.form.item'), role: 'name' },
    {
      key: 'remaining',
      header: t('sales.returns.form.remaining'),
      role: 'amount',
      width: '6rem',
    },
    discount
      ? {
          key: 'amount',
          header: t('sales.returns.form.reduction'),
          role: 'amount',
          width: '9rem',
          required: true,
        }
      : {
          key: 'qty',
          header: t('sales.returns.form.qty'),
          role: 'quantity',
          width: '6rem',
          required: true,
        },
    ...(discount
      ? []
      : [
          {
            key: 'uom',
            header: t('sales.returns.form.unit'),
            role: 'text' as const,
            width: '4.5rem',
          },
        ]),
    ...(prices && !discount
      ? [
          {
            key: 'rate',
            header: t('sales.returns.form.rate'),
            role: 'amount' as const,
            width: '7rem',
          },
        ]
      : []),
    ...(note && source.lines.some((line) => line.serials?.length)
      ? [
          {
            key: 'serial',
            header: t('sales.returns.form.serial'),
            role: 'rate' as const,
            width: '9rem',
          },
        ]
      : []),
  ];

  const numberBox = (
    row: LineDraft,
    name: 'qty' | 'amount',
    label: string,
  ): ReactNode => (
    <div
      className='flex w-full items-center justify-end gap-1.5 in-data-[card-role]:justify-start'
      data-doc-field={row.key}
    >
      <NumberCell
        value={row.values[name] ?? ''}
        onChange={(next) => setCell(row.key, name, next)}
        unit={name === 'qty' ? 'number' : 'money'}
        column={name}
        label={`${label}: ${sourceOf(row).itemName ?? ''}`}
        placeholder='0'
        readOnly={!onChange}
        invalid={Boolean(rowErrors[row.key])}
        className='w-24 min-w-0 in-data-[layout=card]:w-auto in-data-[layout=card]:flex-1 pointer-coarse:h-11'
      />
    </div>
  );
  const serialCell = (row: LineDraft): ReactNode =>
    numberOf(row.values.qty) > 0 && sourceOf(row).serials?.length ? (
      <Input
        list={`${listId}-${row.key}`}
        value={row.values.serialNo ?? ''}
        onChange={(event) => setCell(row.key, 'serialNo', event.target.value)}
        disabled={!onChange}
        aria-label={`${t('sales.returns.form.serial')}: ${sourceOf(row).itemName ?? ''}`}
        placeholder={t('sales.returns.form.serialHint')}
        className='w-full min-w-0 text-left pointer-coarse:h-11'
      />
    ) : (
      <span className='text-muted-foreground'>-</span>
    );
  const renderCell = (row: LineDraft, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'item':
        return (
          <span className='font-medium break-words'>
            {sourceOf(row).itemName}
          </span>
        );
      case 'remaining':
        return (
          <span
            className='tabular-nums'
            title={t('sales.returns.form.soldOf', {
              qty: `${figure(soldOf(sourceOf(row)))} ${unitName(row)}`,
            })}
          >
            {figure(left(row))}
          </span>
        );
      case 'qty':
        return numberBox(row, 'qty', t('sales.returns.form.qty'));
      case 'amount':
        return numberBox(row, 'amount', t('sales.returns.form.reduction'));
      case 'uom':
        return <span className='text-muted-foreground'>{unitName(row)}</span>;
      case 'rate':
        return (
          <span className='tabular-nums'>
            {sourceOf(row).rate === undefined ? '' : figure(sourceOf(row).rate!)}
          </span>
        );
      default:
        return serialCell(row);
    }
  };

  const field = (
    name: string,
    node: ReactNode,
    options: { required?: boolean } = {},
  ): ReactElement => (
    <DocField
      name={name}
      label={t(`sales.returns.fields.${name}`)}
      required={options.required}
      error={problems[name]}
      htmlFor={`${idPrefix}-${name}`}
    >
      {node}
    </DocField>
  );

  const kindChoice = (kind: 'goods' | 'discount'): ReactElement => {
    const chosen = (values.returnKind || 'goods') === kind;
    return (
      <label
        data-choice={kind}
        className={cn(
          'flex cursor-pointer items-start gap-2 rounded-md border bg-card p-2.5 pointer-coarse:min-h-11',
          chosen && 'border-primary ring-1 ring-primary',
        )}
      >
        <input
          type='radio'
          name={`${idPrefix}-returnKind`}
          className='mt-1'
          checked={chosen}
          disabled={!onChange}
          onChange={() => setValue('returnKind', kind)}
        />
        <span className='grid gap-0.5'>
          <span className='text-13 font-semibold'>
            {t(`sales.returns.kind.${kind}`)}
          </span>
          <span className='text-12 text-muted-foreground'>
            {t(`sales.returns.kind.${kind}Note`)}
          </span>
        </span>
      </label>
    );
  };
  const refundChoice = (own: boolean): ReactElement => {
    const chosen = (values.updateOutstandingForSelf === 'true') === own;
    return (
      <label
        data-choice={own ? 'self' : 'original'}
        className={cn(
          'flex cursor-pointer items-start gap-2 rounded-md border bg-card p-2.5 pointer-coarse:min-h-11',
          chosen && 'border-primary ring-1 ring-primary',
        )}
      >
        <input
          type='radio'
          name={`${idPrefix}-refund`}
          className='mt-1'
          checked={chosen}
          disabled={!onChange}
          onChange={() =>
            setValue('updateOutstandingForSelf', own ? 'true' : '')
          }
        />
        <span className='grid gap-0.5'>
          <span className='text-13 font-semibold'>
            {t(`sales.returns.refund.${own ? 'self' : 'original'}`)}
          </span>
          <span className='text-12 text-muted-foreground'>
            {t(`sales.returns.refund.${own ? 'selfNote' : 'originalNote'}`, {
              owed: figure(source.outstanding ?? 0),
            })}
          </span>
        </span>
      </label>
    );
  };

  const lines = (
    <div className='grid min-w-0 gap-3'>
      {!note && !discount && source.updateStock ? (
        <label
          data-slot='return-stock'
          className='flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-13 pointer-coarse:min-h-11'
        >
          <input
            type='checkbox'
            className='mt-1'
            checked={values.updateStock === 'true'}
            disabled={!onChange}
            onChange={(event) =>
              setValue('updateStock', event.target.checked ? 'true' : '')
            }
          />
          <span>{t('sales.returns.form.stockBack')}</span>
        </label>
      ) : null}
      {note ? (
        <datalist id={listId}>
          {REASONS.map((reason) => (
            <option key={reason} value={t(`sales.returns.reasons.${reason}`)} />
          ))}
        </datalist>
      ) : null}
      {source.lines.map((line) =>
        line.serials?.length ? (
          <datalist key={line.sourceLineId} id={`${listId}-${line.sourceLineId}`}>
            {line.serials.map((serial) => (
              <option key={serial} value={serial} />
            ))}
          </datalist>
        ) : null,
      )}
      <DocLines<LineDraft & { readonly id: string }>
        mode='edit'
        tableId='sales.returnLines'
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
        cardBody={(row) => (
          <div className='grid gap-2 text-13'>
            <div className='flex flex-wrap justify-between gap-x-3 text-muted-foreground tabular-nums'>
              <span>
                {t('sales.returns.form.remainingOf', {
                  qty: `${figure(left(row))} ${unitName(row)}`,
                })}
              </span>
              <span>
                {t('sales.returns.form.soldOf', {
                  qty: `${figure(soldOf(sourceOf(row)))} ${unitName(row)}`,
                })}
              </span>
            </div>
            <div className='grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2'>
              {numberBox(
                row,
                discount ? 'amount' : 'qty',
                discount
                  ? t('sales.returns.form.reduction')
                  : t('sales.returns.form.qty'),
              )}
              <span className='text-muted-foreground'>
                {discount ? '' : unitName(row)}
              </span>
            </div>
            {!discount && note ? serialCell(row) : null}
          </div>
        )}
        cellDeps={[t, i18n.language, draft, problems, onChange]}
        rowLabel={(_row, index) => t('sales.returns.form.row', { number: index + 1 })}
        rowTitle={(row) => sourceOf(row).itemName ?? ''}
      />
      {!note ? (
        <fieldset data-slot='return-refund' className='grid gap-3 pt-2'>
          <legend className='mb-2 text-14 font-semibold'>
            {t('sales.returns.refund.title')}
          </legend>
          <div className='grid gap-2 @min-[40rem]/doc:grid-cols-2'>
            {refundChoice(false)}
            {refundChoice(true)}
          </div>
        </fieldset>
      ) : null}
    </div>
  );

  const facts: DocMetaItem[] = [
    {
      key: 'customer',
      label: t('sales.returns.customer'),
      value: source.customerName ?? '',
      strong: true,
    },
    {
      key: 'source',
      label: t(`sales.returns.from.${source.type}`),
      value: (
        <Link to={recordPath(source.type, source.id)} className={LINK_CLASS}>
          {source.number}
        </Link>
      ),
    },
  ];
  const top = (
    <div className='grid min-w-0 gap-3'>
      <DocView facts meta={facts} />
      {!note ? (
        <fieldset data-slot='return-kind' className='grid gap-2'>
          <legend className='sr-only'>{t('sales.returns.kind.title')}</legend>
          <div className='grid gap-2 @min-[40rem]/doc:grid-cols-2'>
            {kindChoice('goods')}
            {kindChoice('discount')}
          </div>
        </fieldset>
      ) : null}
      <div data-slot='return-fields' className={BAND_FRAME}>
        <div
          className={cn(
            BAND_ROW,
            '@max-[30rem]/band:grid @max-[30rem]/band:grid-cols-2',
          )}
        >
          {field(
            'postingDate',
            <DatePicker
              id={`${idPrefix}-postingDate`}
              label={t('sales.returns.fields.postingDate')}
              value={values.postingDate ?? ''}
              onChange={(next) => setValue('postingDate', next)}
              disabled={!onChange}
              className={cn('w-full min-w-0', problems.postingDate && DOC_INVALID_CLASS)}
            />,
            { required: true },
          )}
          {note
            ? field(
                'returnReason',
                <Input
                  id={`${idPrefix}-returnReason`}
                  list={listId}
                  value={values.returnReason ?? ''}
                  onChange={(event) => setValue('returnReason', event.target.value)}
                  disabled={!onChange}
                  maxLength={255}
                  placeholder={t('sales.returns.form.reasonHint')}
                  aria-invalid={Boolean(problems.returnReason) || undefined}
                  className='w-full min-w-0 pointer-coarse:h-11'
                />,
                { required: true },
              )
            : null}
        </div>
      </div>
    </div>
  );

  const totals = prices ? (
    <PropertyGroup title={t('sales.returns.money.title')}>
      <FigureRow
        big
        label={t(
          discount ? 'sales.returns.money.reduction' : 'sales.returns.money.goods',
        )}
        value={goods ? `−${figure(goods)}` : figure(0)}
      />
      <p className='text-12 text-muted-foreground'>
        {t(note ? 'sales.returns.money.noteNote' : 'sales.returns.money.invoiceNote')}
      </p>
    </PropertyGroup>
  ) : undefined;

  const stop = (): ReactNode =>
    source.reason ? (
      <div
        role='alert'
        className='flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-13'
      >
        <CircleAlert aria-hidden className='size-4 text-destructive' />
        {t(`docs.errors.${source.reason}`, {
          number: source.number ?? '',
          defaultValue: t('sales.returns.form.cannot'),
        })}
      </div>
    ) : null;

  return (
    <DocumentFrame
      summary={[source.customerName ?? ''].filter(Boolean)}
      strip={
        <>
          {stop()}
          <DocErrorStrip errors={errors} />
        </>
      }
      top={top}
      lines={lines}
      totals={totals}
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
            summary={t('sales.returns.form.count', { count: typed.length })}
            primary={{
              label: t('sales.returns.form.saveDraft'),
              shortcut: 'Ctrl S',
              onSelect: bar.onSave,
            }}
          />
        ) : undefined
      }
    />
  );
}
