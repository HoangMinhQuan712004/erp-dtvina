import { useFeatureOff } from '#lib/features';
import { useTranslation } from '@nocobase/i18n/client';
import { Check, ChevronDown, CircleAlert, Warehouse, X } from 'lucide-react';
import { useId, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { ChoiceCombobox } from '#components/choice-combobox';
import { CatalogPicker } from '#components/catalog-picker';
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
import {
  SHORT_WIDTH,
  ShortChoices,
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortLink,
  ShortMore,
  ShortNotices,
  ShortParty,
  ShortPlan,
  ShortTable,
  ShortToolbar,
  ShortTotals,
} from '#components/short-form';
import { dayText } from '#lib/day-text';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { ORDER_PATH } from '../selling/config.js';
import { daysText } from '../invoice/short/days-text.js';
import {
  formatAmount,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import {
  DELIVERY_PATH,
  numberOf,
  recordPath,
  REASONS,
  soldOf,
  typedRows,
  type ReturnSource,
  type SourceLine,
} from './model.js';
import { useReturnFigures } from './preview.js';

export interface ReturnBar {
  readonly onSave: () => void;
  readonly busy: boolean;
  readonly edited: number;
  readonly onDiscard: () => void;
  readonly pageSaves?: boolean;
  readonly send?: {
    readonly label: ReactNode;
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
  onReselect,
}: {
  readonly source: ReturnSource;
  readonly draft: CatalogDraft;
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly bar?: ReturnBar;
  readonly idPrefix: string;
  /** A new return: back to picking the sale. */
  readonly onReselect?: () => void;
}): ReactElement {
  const [asking, setAsking] = useState(false);
  const serialsOff = useFeatureOff('serialNumbers');
  const shortEntry = useFeatureOff('fullEntry');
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
  // An invoice can carry one item delivered several times: each row says which note it left with.
  const cameFrom = (row: LineDraft): string | undefined => {
    const { noteNumber, noteDate } = sourceOf(row);
    return noteNumber
      ? [noteNumber, noteDate ? dayText(noteDate) : '']
          .filter(Boolean)
          .join(', ')
      : undefined;
  };
  const cameWith = (row: LineDraft): ReactNode =>
    cameFrom(row) ? (
      <span className='block text-12 font-normal text-muted-foreground tabular-nums'>
        {cameFrom(row)}
      </span>
    ) : null;

  const figures = useReturnFigures(source, draft, prices && Boolean(onChange));
  const owed = source.outstanding ?? 0;
  // More credit than the invoice still owes stays on the return: the server does the same.
  const mustKeep = owed <= 0 || (figures !== undefined && figures.total > owed);
  const kept = mustKeep || values.updateOutstandingForSelf === 'true';
  const figureOf = (row: LineDraft) =>
    figures?.lines.find((line) => line.sourceLineId === row.key);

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

  // A reduction of price is held to the money left, a return to the quantity left.
  const left = (row: LineDraft): number =>
    discount
      ? (sourceOf(row).reducible ?? sourceOf(row).netAmount ?? 0)
      : sourceOf(row).remaining;
  const columns: DocLineColumn[] = [
    { key: 'item', header: t('sales.returns.form.item'), role: 'name' },
    {
      key: 'sold',
      header: t('sales.returns.form.sold'),
      role: 'amount',
      width: '6rem',
    },
    {
      key: 'remaining',
      header: t(
        discount
          ? 'sales.returns.form.reducible'
          : 'sales.returns.form.remaining',
      ),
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
    ...(prices
      ? [
          {
            key: 'rate',
            header: t('sales.returns.form.rate'),
            role: 'amount' as const,
            width: '7rem',
          },
        ]
      : []),
    ...(!discount &&
    source.lines.some((line) => line.lots?.length || line.batchNo)
      ? [
          {
            key: 'batchNo',
            header: t('sales.returns.form.lot'),
            role: 'text' as const,
            width: '12rem',
          },
        ]
      : []),
    ...(!note && !discount && prices
      ? [
          {
            key: 'taxRate',
            header: t('sales.returns.form.tax'),
            role: 'amount' as const,
            width: '4.5rem',
          },
          {
            key: 'back',
            header: t('sales.returns.form.moneyBack'),
            role: 'amount' as const,
            width: '8rem',
          },
        ]
      : []),
    ...(note && !serialsOff && source.lines.some((line) => line.serials?.length)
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
        className={cn(
          'min-w-0 in-data-[layout=card]:w-auto in-data-[layout=card]:flex-1 pointer-coarse:h-11',
          shortEntry ? 'w-full' : 'w-24',
        )}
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
  const lotCell = (row: LineDraft): ReactNode => {
    const lots = sourceOf(row).lots;
    // The short form names the expiry day of the batch under it.
    const day = shortEntry
      ? (lots?.find((lot) => lot.batchNo === row.values.batchNo)?.expiryDate ??
        (lots?.length ? undefined : sourceOf(row).expiryDate))
      : undefined;
    const expires = day ? (
      <small className='block text-12 text-muted-foreground'>
        {t('salesShort.expires', { day: dayText(day) })}
      </small>
    ) : null;
    if (!lots?.length)
      return (
        <span className='block min-w-0'>
          <span className='block truncate' title={sourceOf(row).batchNo}>
            {sourceOf(row).batchNo ?? ''}
          </span>
          {expires}
        </span>
      );
    const select = (
      <ChoiceCombobox
        label={`${t('sales.returns.form.lot')}: ${sourceOf(row).itemName ?? ''}`}
        value={row.values.batchNo}
        options={lots.map((lot) => ({
          value: lot.batchNo,
          label: lot.batchNo,
          note: t('sales.returns.form.lotLeft', {
            qty: `${figure(lot.delivered - lot.returned)} ${unitName(row)}`,
          }),
        }))}
        placeholder={t('sales.returns.form.chooseLot')}
        display={row.values.batchNo || undefined}
        onChange={(next) => setCell(row.key, 'batchNo', next)}
        disabled={!onChange}
        className='pointer-coarse:h-11'
      />
    );
    return (
      <span className='block w-full min-w-0'>
        {select}
        {expires}
      </span>
    );
  };
  // "Trả hết": every row takes what can still come back.
  const takeAll = (): void => {
    onChange?.({
      ...draft,
      lines: {
        ...draft.lines,
        items: items.map((row) => ({
          ...row,
          values: discount
            ? { ...row.values, amount: String(left(row) || '') }
            : { ...row.values, qty: String(left(row) || '') },
        })),
      },
    });
  };
  const renderCell = (row: LineDraft, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'item':
        return (
          <span className='font-medium break-words'>
            {sourceOf(row).itemName}
            {cameWith(row)}
          </span>
        );
      case 'remaining':
        return (
          <span
            className={cn(
              'tabular-nums',
              shortEntry && 'text-muted-foreground',
            )}
            title={
              discount
                ? undefined
                : t('sales.returns.form.soldOf', {
                    qty: `${figure(soldOf(sourceOf(row)))} ${unitName(row)}`,
                  })
            }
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
      case 'sold':
        return (
          <span
            className={cn(
              'tabular-nums',
              shortEntry && 'text-muted-foreground',
            )}
          >
            {figure(soldOf(sourceOf(row)))}
          </span>
        );
      case 'taxRate': {
        const found = figureOf(row);
        return (
          <span className='tabular-nums'>
            {found ? `${figure(found.taxRate)}%` : ''}
          </span>
        );
      }
      case 'back': {
        const found = figureOf(row);
        return (
          <span className='font-semibold tabular-nums'>
            {found
              ? figure(found.amount)
              : !note && !figures && numberOf(row.values.qty) > 0
                ? '…'
                : ''}
          </span>
        );
      }
      case 'batchNo':
        return lotCell(row);
      case 'rate':
        return (
          <span
            className={cn(
              'tabular-nums',
              shortEntry && 'text-muted-foreground',
            )}
          >
            {sourceOf(row).rate === undefined
              ? ''
              : figure(sourceOf(row).rate!)}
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
    const chosen = kept === own;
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
          disabled={!onChange || (mustKeep && !own)}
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
              owed: figure(owed),
            })}
          </span>
        </span>
      </label>
    );
  };

  const over = typed.filter(
    (row) =>
      numberOf(discount ? row.values.amount : row.values.qty) > left(row),
  );
  const amountText = (row: LineDraft): string =>
    discount ? figure(left(row)) : `${figure(left(row))} ${unitName(row)}`;
  // The goods the confirmation puts back in the warehouse, by the note it makes or by the invoice itself.
  const coming = discount
    ? []
    : typed.filter(
        (row) =>
          note || values.updateStock === 'true' || sourceOf(row).delivery,
      );
  const goodsText = coming
    .map(
      (row) =>
        `${figure(numberOf(row.values.qty))} ${unitName(row)} ${sourceOf(row).itemName ?? ''}`,
    )
    .join(', ');
  const made: string[] = [];
  if (typed.length) {
    if (note || (values.updateStock !== 'true' && coming.length > 0))
      made.push(
        t(
          `sales.returns.made.${note || source.returnsGoods !== false ? 'note' : 'noteWaits'}`,
          { goods: goodsText },
        ),
      );
    if (!note) {
      const money = !figures ? 'Plain' : kept ? 'Kept' : 'Off';
      made.push(
        t(`sales.returns.made.${discount ? 'discount' : 'invoice'}${money}`, {
          amount: figures ? figure(figures.total) : '',
        }),
      );
    }
  }

  const lines = (
    <div className='grid min-w-0 gap-3'>
      {note ? (
        <div
          data-slot='return-unbilled'
          className='rounded-lg border bg-card px-3 py-2 text-13'
        >
          <p className='font-semibold'>{t('sales.returns.form.unbilled')}</p>
          <p className='text-muted-foreground'>
            {t('sales.returns.form.unbilledNote')}
          </p>
        </div>
      ) : null}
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
      {!discount ? (
        <datalist id={listId}>
          {REASONS.map((reason) => (
            <option key={reason} value={t(`sales.returns.reasons.${reason}`)} />
          ))}
        </datalist>
      ) : null}
      {source.lines.map((line) =>
        line.serials?.length ? (
          <datalist
            key={line.sourceLineId}
            id={`${listId}-${line.sourceLineId}`}
          >
            {line.serials.map((serial) => (
              <option key={serial} value={serial} />
            ))}
          </datalist>
        ) : null,
      )}
      {onChange ? (
        <div className='flex justify-end'>
          <Button
            type='button'
            variant='link'
            data-slot='return-all'
            className='px-0 pointer-coarse:min-h-11'
            onClick={takeAll}
          >
            {t('sales.returns.form.takeAll')}
          </Button>
        </div>
      ) : null}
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
              {cameWith(row)}
            </span>
          ) : (
            renderCell(row, column)
          )
        }
        cardBody={(row) => (
          <div className='grid gap-2 text-13'>
            <div className='flex flex-wrap justify-between gap-x-3 text-muted-foreground tabular-nums'>
              <span>
                {discount
                  ? `${t('sales.returns.form.reducible')} ${figure(left(row))}`
                  : t('sales.returns.form.remainingOf', {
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
            {!discount && sourceOf(row).lots?.length ? lotCell(row) : null}
            {!discount && note && !serialsOff ? serialCell(row) : null}
          </div>
        )}
        cellDeps={[t, i18n.language, draft, problems, onChange]}
        rowLabel={(_row, index) =>
          t('sales.returns.form.row', { number: index + 1 })
        }
        rowTitle={(row) => sourceOf(row).itemName ?? ''}
      />
      {onChange
        ? over.map((row) => (
            <div
              key={row.key}
              role='alert'
              data-slot='return-over'
              className='flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-13'
            >
              <span className='font-semibold text-destructive'>
                {t(
                  `sales.returns.form.${discount ? 'overDiscount' : 'overQty'}`,
                  {
                    item: sourceOf(row).itemName ?? '',
                    left: amountText(row),
                    sold: `${figure(soldOf(sourceOf(row)))} ${unitName(row)}`,
                  },
                )}
              </span>
              <Button
                type='button'
                variant='outline'
                size='sm'
                className='pointer-coarse:min-h-11'
                onClick={() =>
                  setCell(
                    row.key,
                    discount ? 'amount' : 'qty',
                    String(left(row)),
                  )
                }
              >
                {t(
                  `sales.returns.form.${discount ? 'reduceTo' : 'returnOnly'}`,
                  { left: amountText(row) },
                )}
              </Button>
            </div>
          ))
        : null}
      {!note ? (
        <fieldset data-slot='return-refund' className='grid gap-3 pt-2'>
          <legend className='mb-2 text-14 font-semibold'>
            {t('sales.returns.refund.title')}
          </legend>
          <div className='grid gap-2 @min-[40rem]/doc:grid-cols-2'>
            {owed > 0 ? refundChoice(false) : null}
            {refundChoice(true)}
          </div>
        </fieldset>
      ) : null}
      {onChange && made.length ? (
        <div
          data-slot='return-made'
          className='grid gap-1 rounded-lg border bg-muted/40 px-3 py-2 text-13'
        >
          <p className='font-semibold'>{t('sales.returns.made.title')}</p>
          <ul className='grid gap-1'>
            {made.map((one) => (
              <li key={one} className='flex items-start gap-2'>
                <Check aria-hidden className='mt-0.5 size-4 text-primary' />
                <span className='min-w-0'>{one}</span>
              </li>
            ))}
          </ul>
        </div>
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
        <span className='inline-flex items-center gap-1'>
          <Link to={recordPath(source.type, source.id)} className={LINK_CLASS}>
            {source.number}
          </Link>
          {onReselect ? (
            <Button
              type='button'
              variant='ghost'
              size='icon-sm'
              data-slot='return-reselect'
              aria-label={t('sales.returns.form.reselect')}
              className='pointer-coarse:size-11'
              onClick={() =>
                typed.length || values.returnReason
                  ? setAsking(true)
                  : onReselect()
              }
            >
              <X aria-hidden />
            </Button>
          ) : null}
        </span>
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
              className={cn(
                'w-full min-w-0',
                problems.postingDate && DOC_INVALID_CLASS,
              )}
            />,
            { required: true },
          )}
          {!discount
            ? field(
                'returnReason',
                <span className='relative block'>
                  <Input
                    id={`${idPrefix}-returnReason`}
                    list={listId}
                    value={values.returnReason ?? ''}
                    onChange={(event) =>
                      setValue('returnReason', event.target.value)
                    }
                    disabled={!onChange}
                    maxLength={255}
                    placeholder={t('sales.returns.form.reasonHint')}
                    aria-invalid={Boolean(problems.returnReason) || undefined}
                    className={cn(
                      'w-full min-w-0 pointer-coarse:h-11',
                      shortEntry &&
                        'pr-7 [&::-webkit-calendar-picker-indicator]:opacity-0',
                    )}
                  />
                  {shortEntry ? (
                    <ChevronDown
                      aria-hidden
                      className='pointer-events-none absolute top-1/2 right-1.5 size-4 -translate-y-1/2 text-muted-foreground'
                    />
                  ) : null}
                </span>,
                { required: true },
              )
            : null}
          {!discount
            ? field(
                'warehouse',
                <CatalogPicker
                  id={`${idPrefix}-warehouse`}
                  label={t('sales.returns.fields.warehouse')}
                  noun={t('sales.returns.fields.warehouse')}
                  source='documents/deliveryNote/options/setWarehouse'
                  icon={Warehouse}
                  tone='amber'
                  value={values.warehouse || null}
                  onChange={(next) => setValue('warehouse', next ?? '')}
                  disabled={!onChange}
                  clearable
                  emptyText={t('sales.returns.form.sameWarehouse')}
                />,
              )
            : null}
        </div>
      </div>
    </div>
  );

  const sign = kept ? '' : '−';
  const debtBox = figures ? (
    <PropertyGroup
      title={
        kept
          ? t('sales.returns.money.weOwe')
          : t('sales.returns.money.debtOf', { number: source.number ?? '' })
      }
    >
      {kept ? null : (
        <FigureRow
          label={t(
            `sales.returns.money.${discount ? 'beforeDiscount' : 'before'}`,
          )}
          value={figure(owed)}
        />
      )}
      <FigureRow
        label={t(
          discount
            ? 'sales.returns.money.reduction'
            : 'sales.returns.money.goods',
        )}
        value={`${sign}${figure(figures.net)}`}
      />
      {figures.tax ? (
        <FigureRow
          label={t('sales.returns.money.vat')}
          value={`${sign}${figure(figures.tax)}`}
        />
      ) : null}
      <FigureRow
        big
        label={t(`sales.returns.money.${kept ? 'owedBack' : 'left'}`)}
        value={figure(kept ? figures.total : owed - figures.total)}
      />
    </PropertyGroup>
  ) : undefined;

  const totals = debtBox ? (
    debtBox
  ) : prices ? (
    <PropertyGroup title={t('sales.returns.money.title')}>
      <FigureRow
        big
        label={t(
          discount
            ? 'sales.returns.money.reduction'
            : 'sales.returns.money.goods',
        )}
        value={goods ? `−${figure(goods)}` : figure(0)}
      />
      <p className='text-12 text-muted-foreground'>
        {t(
          note
            ? 'sales.returns.money.noteNote'
            : 'sales.returns.money.invoiceNote',
        )}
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

  const ask = (
    <AlertDialog open={asking} onOpenChange={setAsking}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('sales.returns.form.reselectAsk')}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t('sales.returns.form.reselectNote')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t('sales.returns.form.stay')}</AlertDialogCancel>
          <AlertDialogAction onClick={onReselect}>
            {t('sales.returns.form.reselect')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );

  const barNode = bar ? (
    <DocBar
      shortcuts={!bar.pageSaves}
      edited={bar.edited}
      errors={errors.length}
      onDiscard={bar.onDiscard}
      discardOnPhone
      send={
        bar.send
          ? { ...bar.send, disabled: bar.send.disabled || over.length > 0 }
          : undefined
      }
      sendInline
      busy={bar.busy}
      summary={
        shortEntry
          ? undefined
          : t('sales.returns.form.count', { count: typed.length })
      }
      primary={{
        label: t('sales.returns.form.saveDraft'),
        shortcut: 'Ctrl S',
        onSelect: bar.onSave,
      }}
    />
  ) : undefined;

  if (shortEntry) {
    const width: Readonly<Record<string, string>> = {
      sold: SHORT_WIDTH.taken,
      remaining: discount ? SHORT_WIDTH.reduceThis : SHORT_WIDTH.returnThis,
      qty: SHORT_WIDTH.returnThis,
      amount: SHORT_WIDTH.reduceThis,
      uom: SHORT_WIDTH.uom,
      rate: SHORT_WIDTH.rate,
      lineAmount: SHORT_WIDTH.amount,
      back: SHORT_WIDTH.amount,
      taxRate: SHORT_WIDTH.discount,
      batchNo: SHORT_WIDTH.lot,
      serial: SHORT_WIDTH.own,
    };
    const named = new Map(columns.map((column) => [column.key, column]));
    if (discount && prices)
      named.set('lineAmount', {
        key: 'lineAmount',
        header: t('salesShort.lineAmount'),
        role: 'amount',
      });
    // The order of the mock: a return reads sold, left, this time; a reduction reads what was sold, then what may be taken off.
    const order = discount
      ? ['item', 'sold', 'uom', 'rate', 'lineAmount', 'remaining', 'amount']
      : [
          'item',
          'sold',
          'remaining',
          'qty',
          'uom',
          'rate',
          'back',
          'taxRate',
          'batchNo',
          'serial',
        ];
    const shortColumns = order.flatMap((key): DocLineColumn[] => {
      const column = named.get(key);
      if (!column) return [];
      return [
        key === 'item'
          ? { ...column, width: undefined, defaultPinned: true }
          : {
              ...column,
              width: width[key],
              // What was sold, what is left and the price are read, not typed: plain weight, not a total's.
              role:
                key === 'uom'
                  ? 'text'
                  : key === 'sold' || key === 'remaining' || key === 'rate'
                    ? 'rate'
                    : column.role,
              ...(key === 'taxRate' ? { defaultHidden: true } : {}),
              // The boxes a return cannot be saved without never leave the table, so a hidden column needs no panel on a line.
              required: key === 'qty' || key === 'amount' || key === 'batchNo',
              keepFloor: true,
            },
      ];
    });
    const orders = source.orders ?? [];
    const notes = source.notes ?? [];
    const delivered = daysText(source.deliveredOn ?? [], (first, last) =>
      t('saleInvoiceShort.and', { first, last }),
    );
    const linkList = (
      path: string,
      list: readonly { id: string; number: string }[],
    ): ReactNode => (
      <span className='inline-flex flex-wrap justify-end gap-x-2'>
        {list.map((one) => (
          <Link
            key={one.id}
            to={`${path}/${encodeURIComponent(one.id)}`}
            className={LINK_CLASS}
          >
            {one.number}
          </Link>
        ))}
      </span>
    );
    const reselect = (): void => {
      if (typed.length || values.returnReason) setAsking(true);
      else onReselect?.();
    };
    const sourceLink = (
      <Link to={recordPath(source.type, source.id)} data-short-party-plain>
        {source.number}
      </Link>
    );
    const moved = figures !== undefined && !note ? figures.total : undefined;
    const sign = kept ? '' : '−';
    // The money is worked out by the server: until its answer the strip says it is coming, never zero.
    const waiting = !note && typed.length > 0 && figures === undefined;
    const money = (value: number | undefined): string =>
      waiting ? '…' : value ? `${sign}${figure(value)}` : figure(0);
    const totalsCells = [
      !note && prices
        ? {
            key: 'before',
            label: t(
              discount
                ? 'salesShort.debtBeforeDiscount'
                : 'salesShort.debtBefore',
            ),
            value: figure(owed),
          }
        : false,
      prices
        ? {
            key: 'goods',
            label: t(
              discount
                ? 'sales.returns.money.reduction'
                : 'sales.returns.money.goods',
            ),
            value: money(figures?.net),
          }
        : false,
      prices
        ? {
            key: 'tax',
            label: t('sales.returns.money.vat'),
            value: money(figures?.tax),
          }
        : false,
    ] as const;
    return (
      <ShortForm
        slot='sales-return-short'
        strip={
          <>
            {ask}
            <DocErrorStrip errors={errors} />
          </>
        }
        left={
          <>
            <ShortParty
              field='returnAgainst'
              label={t('salesShort.returnFrom')}
              required
              id={source.customer}
              name={source.customerName ?? ''}
              control={sourceLink}
              sub={source.customerName}
              onClear={onReselect ? reselect : undefined}
              clearLabel={t('sales.returns.form.reselect')}
            >
              {orders.length ? (
                <ShortLink label={t('sales.screens.invoice.chain.order')}>
                  {linkList(ORDER_PATH, orders)}
                </ShortLink>
              ) : null}
              {notes.length ? (
                <ShortLink label={t('sales.screens.invoice.chain.note')}>
                  {linkList(DELIVERY_PATH, notes)}
                </ShortLink>
              ) : null}
              {delivered ? (
                <ShortLink label={t('sales.screens.invoice.chain.deliveredOn')}>
                  {delivered}
                </ShortLink>
              ) : null}
            </ShortParty>
            {!note ? (
              <div data-slot='return-kind' className='contents'>
                <ShortChoices
                  stacked
                  label={t('sales.returns.kind.title')}
                  value={discount ? 'discount' : 'goods'}
                  onChange={(kind) => setValue('returnKind', kind)}
                  options={(['goods', 'discount'] as const).map((kind) => ({
                    value: kind,
                    label:
                      kind === 'discount'
                        ? t('salesShort.discountOnly')
                        : t(`sales.returns.kind.${kind}`),
                    disabled: !onChange,
                  }))}
                />
              </div>
            ) : null}
            <ShortFacts>
              <ShortFact
                name='postingDate'
                label={t('sales.returns.fields.postingDate')}
                required
                secondary
                htmlFor={`${idPrefix}-postingDate`}
                error={problems.postingDate}
              >
                <DatePicker
                  id={`${idPrefix}-postingDate`}
                  label={t('sales.returns.fields.postingDate')}
                  value={values.postingDate ?? ''}
                  onChange={(next) => setValue('postingDate', next)}
                  disabled={!onChange}
                  clearable={false}
                  className='w-full min-w-0'
                />
              </ShortFact>
              {!discount ? (
                <>
                  <ShortFact
                    name='returnReason'
                    label={t('sales.returns.fields.returnReason')}
                    required
                    htmlFor={`${idPrefix}-returnReason`}
                    error={problems.returnReason}
                  >
                    <Input
                      id={`${idPrefix}-returnReason`}
                      list={listId}
                      value={values.returnReason ?? ''}
                      onChange={(event) =>
                        setValue('returnReason', event.target.value)
                      }
                      disabled={!onChange}
                      maxLength={255}
                      placeholder={t('sales.returns.form.reasonHint')}
                    />
                  </ShortFact>
                  <ShortFact
                    name='warehouse'
                    secondary
                    label={t('sales.returns.fields.warehouse')}
                    htmlFor={`${idPrefix}-warehouse`}
                    error={problems.warehouse}
                  >
                    <CatalogPicker
                      id={`${idPrefix}-warehouse`}
                      label={t('sales.returns.fields.warehouse')}
                      noun={t('sales.returns.fields.warehouse')}
                      source='documents/deliveryNote/options/setWarehouse'
                      icon={Warehouse}
                      tone='amber'
                      value={values.warehouse || null}
                      onChange={(next) => setValue('warehouse', next ?? '')}
                      disabled={!onChange}
                      clearable
                      emptyText={t('sales.returns.form.sameWarehouse')}
                    />
                  </ShortFact>
                </>
              ) : null}
              <ShortMore />
            </ShortFacts>
          </>
        }
        bar={barNode}
      >
        <ShortToolbar
          title={t(
            discount ? 'salesShort.discountLines' : 'salesShort.returnLines',
          )}
          // Several rows of one item (one invoice, several notes) are counted as rows.
          count={t(
            new Set(items.map((row) => row.values.itemCode)).size < items.length
              ? discount
                ? 'salesShort.discountLinesCount'
                : 'salesShort.returnLinesCount'
              : discount
                ? 'salesShort.discountCount'
                : 'salesShort.returnCount',
            { count: typed.length, total: items.length },
          )}
        >
          {onChange ? (
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='pointer-coarse:min-h-11'
              data-slot='return-all'
              onClick={takeAll}
            >
              <Check data-icon='inline-start' aria-hidden />
              {t('sales.returns.form.takeAll')}
            </Button>
          ) : null}
        </ShortToolbar>
        <ShortNotices
          items={[
            source.reason
              ? {
                  key: 'reason',
                  tone: 'danger',
                  title: t(`docs.errors.${source.reason}`, {
                    number: source.number ?? '',
                    defaultValue: t('sales.returns.form.cannot'),
                  }),
                }
              : null,
            note
              ? {
                  key: 'unbilled',
                  tone: 'info',
                  slot: 'return-unbilled',
                  title: t('sales.returns.form.unbilled'),
                  text: t('sales.returns.form.unbilledNote'),
                }
              : null,
            ...(onChange ? over : []).map((row) => ({
              key: `over-${row.key}`,
              tone: 'danger' as const,
              slot: 'return-over',
              title: t(
                `sales.returns.form.${discount ? 'overDiscount' : 'overQty'}`,
                {
                  item: sourceOf(row).itemName ?? '',
                  left: amountText(row),
                  sold: `${figure(soldOf(sourceOf(row)))} ${unitName(row)}`,
                },
              ),
              actions: (
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  className='pointer-coarse:min-h-11'
                  onClick={() =>
                    setCell(
                      row.key,
                      discount ? 'amount' : 'qty',
                      String(left(row)),
                    )
                  }
                >
                  {t(
                    `sales.returns.form.${discount ? 'reduceTo' : 'returnOnly'}`,
                    { left: amountText(row) },
                  )}
                </Button>
              ),
            })),
          ]}
        />
        {!discount ? (
          <datalist id={listId}>
            {REASONS.map((reason) => (
              <option
                key={reason}
                value={t(`sales.returns.reasons.${reason}`)}
              />
            ))}
          </datalist>
        ) : null}
        {source.lines.map((line) =>
          line.serials?.length ? (
            <datalist
              key={line.sourceLineId}
              id={`${listId}-${line.sourceLineId}`}
            >
              {line.serials.map((serial) => (
                <option key={serial} value={serial} />
              ))}
            </datalist>
          ) : null,
        )}
        <ShortTable>
          <DocLines<LineDraft & { readonly id: string }>
            mode='edit'
            short
            shortCardColumns={[discount ? 'amount' : 'qty']}
            cardLead={(row) =>
              `${t(
                discount
                  ? 'sales.returns.form.reducible'
                  : 'sales.returns.form.remaining',
              ).toLocaleLowerCase(i18n.language)} ${figure(left(row))}`
            }
            cardSub={(row) => {
              const line = sourceOf(row);
              const batch = row.values.batchNo || line.batchNo;
              return {
                text: batch
                  ? `${t('sales.returns.form.lot')} ${batch}`
                  : `${t('sales.returns.form.sold').toLocaleLowerCase(i18n.language)} ${figure(soldOf(line))}`,
              };
            }}
            hiddenStayHidden
            tableId='sales.returnLines.short'
            rows={items.map((row) => ({ ...row, id: row.key }))}
            columns={shortColumns}
            rowErrors={rowErrors}
            renderCell={(row, column) =>
              column.key === 'item' ? (
                <ShortItem
                  itemCode={row.values.itemCode ?? ''}
                  sub={cameFrom(row)}
                >
                  <b data-short-item-name title={sourceOf(row).itemName ?? ''}>
                    {sourceOf(row).itemName}
                  </b>
                </ShortItem>
              ) : column.key === 'lineAmount' ? (
                <span className='tabular-nums'>
                  {sourceOf(row).netAmount === undefined
                    ? ''
                    : figure(sourceOf(row).netAmount!)}
                </span>
              ) : (
                renderCell(row, column)
              )
            }
            cellDeps={[t, i18n.language, draft, figures, problems, onChange]}
            rowLabel={(_row, index) =>
              t('sales.returns.form.row', { number: index + 1 })
            }
            rowTitle={(row) => sourceOf(row).itemName ?? ''}
          />
        </ShortTable>
        {!note ? (
          <div data-slot='return-refund'>
            <ShortChoices
              label={t('salesShort.refundTitle')}
              value={kept ? 'self' : 'original'}
              onChange={(by) =>
                setValue(
                  'updateOutstandingForSelf',
                  by === 'self' ? 'true' : '',
                )
              }
              options={[
                {
                  value: 'original' as const,
                  label: t('salesShort.refundOriginal'),
                  hint:
                    owed <= 0
                      ? t('salesShort.refundOriginalPaid')
                      : mustKeep
                        ? t('salesShort.refundOriginalShort', {
                            owed: figure(owed),
                          })
                        : t('salesShort.refundOriginalNote', {
                            owed: figure(owed),
                          }),
                  disabled: !onChange || mustKeep,
                },
                {
                  value: 'self' as const,
                  label: t('salesShort.refundSelf'),
                  hint: t('salesShort.refundSelfNote'),
                  disabled: !onChange,
                },
              ]}
            />
          </div>
        ) : null}
        {onChange && made.length ? (
          <div data-slot='return-made'>
            <ShortPlan lead={t('sales.returns.made.title')}>
              {made.join('; ')}
            </ShortPlan>
          </div>
        ) : null}
        {prices ? (
          <ShortTotals
            slot='doc-totals'
            cells={totalsCells}
            total={
              note
                ? {
                    key: 'left',
                    label: t(
                      discount
                        ? 'sales.returns.money.reduction'
                        : 'sales.returns.money.goods',
                    ),
                    value: `${figure(goods)} đ`,
                  }
                : {
                    key: 'left',
                    label: kept
                      ? t('sales.returns.money.owedBack')
                      : t('salesShort.debtLeft'),
                    value: waiting
                      ? '…'
                      : `${figure(kept ? (moved ?? 0) : owed - (moved ?? 0))} đ`,
                  }
            }
          />
        ) : null}
      </ShortForm>
    );
  }

  return (
    <DocumentFrame
      summary={[source.customerName ?? ''].filter(Boolean)}
      strip={
        <>
          {ask}
          {stop()}
          <DocErrorStrip errors={errors} />
        </>
      }
      top={top}
      lines={lines}
      totals={totals}
      totalsWide
      placement='page'
      bar={barNode}
    />
  );
}
