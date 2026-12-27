import { useTranslation } from '@nocobase/i18n/client';
import { CheckCheck, CircleAlert, Info, X } from 'lucide-react';
import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { DatePicker } from '#components/date-picker';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocLines,
  DocView,
  DOC_INVALID_CLASS,
  type DocError,
  type DocLineColumn,
} from '#components/document-form';
import { FRAME_FILL_FLUSH } from '#components/document-form/frame-fill';
import {
  FootCard,
  FootRow,
  FootTotal,
  ShortFoot,
} from '#components/document-form/short-foot';
import {
  ShortChoices,
  ShortFact,
  ShortFacts,
  ShortForm,
  ShortItem,
  ShortLink,
  ShortNotices,
  ShortParty,
  ShortPlan,
  ShortTable,
  ShortToolbar,
  ShortTotals,
  SHORT_WIDTH,
} from '#components/short-form';
import { TimeInput } from '#components/time-input';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { useFeatureOff } from '#lib/features';

import { RECEIPT_PATH } from '../config.js';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import {
  formatAmount,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { numberOf } from '../model.js';
import { dayText } from '../reports/model.js';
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
import { OrderLink } from '../receipt/fields.js';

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

const HEAD_ROW =
  'grid min-w-0 grid-cols-1 gap-x-5 gap-y-3 [&>*]:min-w-0 @min-[30rem]/doc:grid-cols-2 @min-[60rem]/doc:grid-cols-[minmax(0,1.7fr)_minmax(0,1.15fr)_minmax(0,1fr)_minmax(0,1.1fr)]';

/** "Trả xong, đơn còn thiếu": what the order waits for once these goods are back. */
function ShortAfter({
  line,
  unit,
  refused,
  short = false,
}: {
  readonly line: Preview['lines'][number] | undefined;
  readonly unit: string;
  readonly refused: boolean;
  /** The short form's words (mb-moi-tra-hang-ncc): "đủ", "trước đó đủ". */
  readonly short?: boolean;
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
        {t(short ? 'shortForms.returns.full' : 'purchasingReturns.form.full')}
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
          ? t(
              short
                ? 'shortForms.returns.beforeShort'
                : 'purchasingReturns.form.beforeShort',
              { qty: `${figure(before)} ${unit}` },
            )
          : t(
              short
                ? 'shortForms.returns.beforeFull'
                : 'purchasingReturns.form.beforeFull',
            )}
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
    refused || value === undefined
      ? wait
      : value === 0
        ? figure(0)
        : `${sign}${figure(value)}`;
  const big = (value: number | undefined): ReactNode =>
    refused || value === undefined ? wait : withUnit(value);
  const row = (name: string, label: string, value: ReactNode): ReactElement => (
    <FootRow name={name} label={label}>
      {value}
    </FootRow>
  );
  const note = (text: string): ReactElement => (
    <p className='text-12 text-muted-foreground'>{text}</p>
  );
  const taken = money ? money.tax - money.taxLater : 0;
  if (source.paid)
    return (
      <FootCard
        tone='money'
        slot='return-money'
        title={t('purchasingReturns.form.owedBackTitle', {
          supplier: source.supplierName ?? '',
        })}
      >
        {row('goods', t('purchasingReturns.money.goods'), show(money?.goods))}
        {taken > 0
          ? row('tax', t('purchasingReturns.money.tax'), show(taken))
          : null}
        <FootTotal
          name='owedBack'
          label={t('purchasingReturns.money.owedBack')}
          value={big(money?.owedBack)}
        />
        {note(t('purchasingReturns.form.owedBackNote'))}
      </FootCard>
    );
  const receipt = source.type === 'purchaseReceipt';
  return (
    <FootCard
      tone='money'
      slot='return-money'
      title={
        receipt
          ? t('purchasingReturns.form.receiptDebt')
          : t('purchasingReturns.form.invoiceDebt', {
              number: source.billNo || source.number || '',
            })
      }
    >
      {row('before', t('purchasingReturns.money.before'), figure(source.owed))}
      {row(
        'goods',
        t('purchasingReturns.money.goods'),
        show(money?.goods, '−'),
      )}
      {!receipt && taken > 0
        ? row('tax', t('purchasingReturns.money.tax'), show(taken, '−'))
        : null}
      <FootTotal
        name='left'
        label={t('purchasingReturns.money.left')}
        value={big(money?.left)}
      />
      {money && money.owedBack > 0 && !refused
        ? row(
            'owedBack',
            t('purchasingReturns.money.owedBack'),
            figure(money.owedBack),
          )
        : null}
      {receipt
        ? note(t('purchasingReturns.form.receiptNote'))
        : supplierBills && money && money.taxLater > 0
          ? note(
              t('purchasingReturns.form.taxLater', {
                amount: withUnit(money.taxLater),
              }),
            )
          : null}
    </FootCard>
  );
}

/** "Trả từ": the document the goods came with; a new return may pick another. */
function SourceBox({
  source,
  onReselect,
}: {
  readonly source: ReturnSource;
  readonly onReselect?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const invoice = source.type === 'purchaseInvoice';
  const named = invoice
    ? t('purchasingReturns.form.invoiceNamed', {
        number: source.billNo || source.number || '',
      })
    : (source.number ?? '');
  return (
    <div
      data-slot='return-source'
      className='flex h-9 min-w-0 items-center gap-2 rounded-md border border-input bg-background pl-3 text-sm pointer-coarse:h-11'
    >
      <Link
        to={`${invoice ? INVOICE_PATH : RECEIPT_PATH}/${encodeURIComponent(source.id)}`}
        className='min-w-0 truncate font-medium underline-offset-4 hover:underline'
      >
        {named}
      </Link>
      {invoice && source.billNo ? (
        <span className='shrink-0 text-muted-foreground'>{source.number}</span>
      ) : null}
      {onReselect ? (
        <Button
          type='button'
          variant='ghost'
          size='icon-sm'
          className='ml-auto shrink-0 pointer-coarse:size-11'
          aria-label={t('purchasingReturns.form.reselect')}
          onClick={onReselect}
        >
          <X aria-hidden />
        </Button>
      ) : null}
    </div>
  );
}

/**
 * The draft of a return (mock `mau-tra-hang.html`): the same form for a new one and a saved one. Every figure comes from
 * `purchasing/returns/preview`; the screen adds nothing up.
 */
export function ReturnForm({
  source,
  draft,
  onChange,
  problems,
  bar,
  idPrefix,
  onReselect,
  inRecord = false,
}: {
  readonly source: ReturnSource;
  readonly draft: CatalogDraft;
  /** Absent: the person may not change it. */
  readonly onChange?: (draft: CatalogDraft) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly bar?: ReturnBar;
  readonly idPrefix: string;
  /** A new return: back to picking the document. */
  readonly onReselect?: () => void;
  /** Inside a saved return's page, which says the room under its head. */
  readonly inRecord?: boolean;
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
  // An invoice can carry one item received several times: each row says which receipt it came in with.
  const cameFrom = (row: LineDraft): string | undefined => {
    const { receiptNumber, receiptDate } = sourceOf(row);
    return receiptNumber
      ? [receiptNumber, dayText(receiptDate)].filter(Boolean).join(', ')
      : undefined;
  };
  const cameWith = (row: LineDraft): ReactNode =>
    cameFrom(row) ? (
      <span className='block text-12 font-normal text-muted-foreground tabular-nums'>
        {cameFrom(row)}
      </span>
    ) : null;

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

  // "Trả hết" fills every line with what can go back; the reasons stay, and the cursor goes to the first one missing.
  const rootRef = useRef<HTMLDivElement>(null);
  const [filled, setFilled] = useState(0);
  useEffect(() => {
    if (!filled) return;
    rootRef.current
      ?.querySelector<HTMLInputElement>('input[data-reason-empty]')
      ?.focus();
  }, [filled]);
  const takeAll = (): void => {
    onChange?.({
      ...draft,
      lines: {
        ...draft.lines,
        items: items.map((row) => {
          const most = sourceOf(row)?.returnable ?? 0;
          return most > 0
            ? { ...row, values: { ...row.values, qty: String(most) } }
            : row;
        }),
      },
    });
    setFilled((count) => count + 1);
  };
  const batched = source.lines.some((line) => line.batchNo);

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
  const serialItems = useSerialTracked(
    items.map((row) => row.values.itemCode ?? ''),
  );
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
    ...(batched
      ? [
          {
            key: 'batch',
            header: t('purchasingReturns.form.batch'),
            role: 'text' as const,
            width: '7rem',
          },
        ]
      : []),
    {
      key: 'received',
      header: t('purchasingReturns.form.receivedHead'),
      role: 'amount',
      width: '5.5rem',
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
        data-reason-empty={row.values.returnReason ? undefined : ''}
        className='w-full min-w-0 text-left pointer-coarse:h-11'
      />
    ) : null;
  const afterCell = (row: LineDraft): ReactNode => (
    <ShortAfter
      line={preview?.lines.find((line) => line.sourceLineId === row.key)}
      unit={unitName(row)}
      refused={refusedRow?.key === row.key}
      short={oneDate}
    />
  );
  const returnableText = (row: LineDraft): string =>
    `${figure(sourceOf(row).returnable)} ${unitName(row)}`;
  const receivedText = (row: LineDraft): string =>
    t('purchasingReturns.form.received', {
      qty: `${figure(sourceOf(row).received)} ${unitName(row)}`,
    });
  const batchText = (row: LineDraft): string => sourceOf(row).batchNo ?? '';

  const renderCell = (row: LineDraft, column: DocLineColumn): ReactNode => {
    switch (column.key) {
      case 'item':
        return (
          <span className='font-medium break-words'>
            {sourceOf(row).itemName}
            {cameWith(row)}
          </span>
        );
      case 'batch':
        return <span className='break-words'>{batchText(row)}</span>;
      case 'received':
        return (
          <span className='tabular-nums'>{figure(sourceOf(row).received)}</span>
        );
      case 'returnable':
        return (
          <span className='tabular-nums'>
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
          {batchText(row) ? (
            <span>
              {t('purchasingReturns.form.batchOf', { batch: batchText(row) })}
            </span>
          ) : null}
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
        {serialItems.has(row.values.itemCode ?? '') &&
        numberOf(row.values.qty) > 0 ? (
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
  const billAbout = (by: 'supplier' | 'buyer'): string =>
    by === 'buyer'
      ? t('purchasingReturns.bill.buyerNote')
      : values.billNo
        ? t('purchasingReturns.bill.received')
        : money && !refusal
          ? t('purchasingReturns.bill.later', {
              goods: withUnit(money.goods),
              tax: withUnit(money.taxIfLater),
            })
          : t('purchasingReturns.bill.laterPlain');
  const billChoice = (by: 'supplier' | 'buyer'): ReactElement => {
    const chosen = supplierBills === (by === 'supplier');
    const about = billAbout(by);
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
      <div className='flex min-w-0 flex-wrap items-center justify-between gap-2'>
        <h3 className='text-14 font-semibold'>
          {t('purchasingReturns.form.lines')}
        </h3>
        {onChange ? (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='text-primary pointer-coarse:min-h-11'
            onClick={takeAll}
          >
            <CheckCheck data-icon='inline-start' aria-hidden />
            {t('purchasingReturns.form.takeAll')}
          </Button>
        ) : null}
      </div>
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
              {cameWith(row)}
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
    </div>
  );

  const bill =
    source.type === 'purchaseInvoice' ? (
      <fieldset data-slot='return-bill' className='grid min-w-0 gap-3'>
        <legend className='mb-2 text-14 font-semibold'>
          {t('purchasingReturns.bill.title')}
        </legend>
        <div className='grid gap-2 @min-[40rem]/doc:grid-cols-2'>
          {billChoice('supplier')}
          {billChoice('buyer')}
        </div>
        <div className='grid min-w-0 gap-3 @min-[40rem]/doc:grid-cols-2'>
          {field(
            'billNo',
            textInput('billNo', t('purchasingReturns.bill.none')),
          )}
          {oneDate ? null : field('billDate', dateInput('billDate', true))}
        </div>
      </fieldset>
    ) : null;

  const moneyCard =
    source.owed === null ? null : (
      <DraftMoney
        source={source}
        preview={preview}
        refused={Boolean(refusal)}
        supplierBills={supplierBills}
      />
    );

  const timeInput = (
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
      className={
        oneDate ? 'w-13 shrink-0' : 'w-28 shrink-0 pointer-coarse:w-32'
      }
    />
  );

  // What cannot be saved cannot be confirmed either.
  const send = bar?.send
    ? { ...bar.send, disabled: bar.send.disabled || isRefused }
    : undefined;

  // The short version: the shared frame of the short forms (mb-moi-tra-hang-ncc).
  if (oneDate) {
    const shortColumns: DocLineColumn[] = columns.map((column) => {
      switch (column.key) {
        case 'batch':
          return { ...column, width: SHORT_WIDTH.lot };
        // Narrower than the other forms' figures, so that with a 280px name "Đơn còn thiếu" is whole at 1440.
        case 'received':
          return { ...column, width: '76px' };
        case 'returnable':
          return { ...column, width: '84px', wrapHeader: true };
        case 'qty':
          return { ...column, width: '100px' };
        case 'uom':
          return { ...column, width: '56px' };
        case 'returnReason':
          return {
            ...column,
            role: 'text',
            width: '140px',
            markRequired: true,
          };
        case 'serial':
          return { ...column, width: SHORT_WIDTH.own };
        case 'after':
          return {
            ...column,
            header: t('shortForms.returns.after'),
            width: '112px',
            wrapHeader: false,
          };
        default:
          return column;
      }
    });
    // The batch is the last column of the picture: looked at, seldom needed.
    shortColumns.sort(
      (a, b) => Number(a.key === 'batch') - Number(b.key === 'batch'),
    );
    const receipt = source.type === 'purchaseReceipt';
    const invoiced = !receipt;
    const named = receipt
      ? (source.number ?? '')
      : t('purchasingReturns.form.invoiceNamed', {
          number: source.billNo || source.number || '',
        });
    const sourcePath = `${receipt ? RECEIPT_PATH : INVOICE_PATH}/${encodeURIComponent(source.id)}`;
    const warehouses = [
      ...new Set(source.lines.flatMap((line) => line.warehouseName ?? [])),
    ];
    const fact = (name: string, node: ReactNode): ReactElement => (
      <ShortFact
        name={name}
        label={t(`shortForms.returns.${name}`)}
        htmlFor={`${idPrefix}-${name}`}
        error={problems[name]}
      >
        {node}
      </ShortFact>
    );
    const waiting = t('purchasingReturns.form.notWorked');
    const worked = isRefused ? undefined : money;
    const taken = worked ? worked.tax - worked.taxLater : 0;
    const cell = (value: number | undefined, sign = ''): string =>
      value === undefined
        ? waiting
        : `${value === 0 ? '' : sign}${figure(value)}`;
    return (
      <div
        ref={rootRef}
        data-slot='return-edit'
        className={cn(
          'flex min-h-0 min-w-0 flex-1 flex-col',
          inRecord && FRAME_FILL_FLUSH,
        )}
      >
        <ShortForm
          className='short-buy-return'
          strip={errors.length ? <DocErrorStrip errors={errors} /> : undefined}
          left={
            <>
              <ShortParty
                field='returnAgainst'
                label={t('purchasingReturns.fields.returnAgainst')}
                required
                id={source.supplier}
                name={source.supplierName ?? ''}
                control={
                  <Link
                    to={sourcePath}
                    data-short-party-plain
                    className='pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
                  >
                    {named}
                  </Link>
                }
                sub={source.supplierName}
                onClear={onReselect}
                clearLabel={t('purchasingReturns.form.reselect')}
              >
                {invoiced && source.number ? (
                  <ShortLink label={t('shortForms.returns.invoice')}>
                    <Link
                      to={sourcePath}
                      className='pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
                    >
                      {source.number}
                    </Link>
                  </ShortLink>
                ) : null}
                {source.orders.length ? (
                  <ShortLink label={t('purchasingScreens.receipt.order')}>
                    <span className='inline-flex flex-wrap justify-end gap-x-2'>
                      {source.orders.map((order) => (
                        <OrderLink
                          key={order.id}
                          id={order.id}
                          number={order.number ?? ''}
                        />
                      ))}
                    </span>
                  </ShortLink>
                ) : null}
                {warehouses.length ? (
                  <ShortLink label={t('purchasingReturns.warehouse')}>
                    {warehouses.join(', ')}
                  </ShortLink>
                ) : null}
              </ShortParty>
              <ShortFacts>
                <ShortFact
                  name='postingDate'
                  label={t('purchasingReturns.fields.postingDate')}
                  required
                  htmlFor={`${idPrefix}-postingDate`}
                  error={problems.postingDate ?? problems.postingTime}
                >
                  <div
                    data-with-time
                    className='flex min-w-0 items-center gap-1'
                  >
                    {dateInput('postingDate')}
                    <span data-short-time>{timeInput}</span>
                  </div>
                </ShortFact>
                {fact(
                  'returnDocumentNo',
                  textInput(
                    'returnDocumentNo',
                    t('shortForms.returns.typeNumber'),
                  ),
                )}
                {fact(
                  'collectedBy',
                  textInput('collectedBy', t('shortForms.returns.typeName')),
                )}
                {invoiced
                  ? fact(
                      'billNo',
                      textInput('billNo', t('purchasingReturns.bill.none')),
                    )
                  : null}
              </ShortFacts>
            </>
          }
          bar={
            bar ? (
              <DocBar
                shortcuts={!bar.pageSaves}
                errors={errors.length}
                onDiscard={bar.onDiscard}
                discardOnPhone
                send={send}
                sendInline
                busy={bar.busy}
                primary={{
                  label: t('purchasingScreens.saveDraft'),
                  shortcut: 'Ctrl S',
                  onSelect: bar.onSave,
                }}
              />
            ) : null
          }
        >
          <ShortToolbar
            title={t('purchasingReturns.form.lines')}
            // Several rows of one item (one invoice, several receipts) are counted as rows.
            count={t(
              new Set(items.map((row) => row.values.itemCode)).size <
                items.length
                ? 'shortForms.returns.countLines'
                : 'shortForms.returns.count',
              { count: typed.length, total: items.length },
            )}
          >
            {onChange ? (
              <Button
                type='button'
                variant='outline'
                size='sm'
                className='pointer-coarse:min-h-11'
                onClick={takeAll}
              >
                <CheckCheck data-icon='inline-start' aria-hidden />
                {t('purchasingReturns.form.takeAll')}
              </Button>
            ) : null}
          </ShortToolbar>
          <ShortNotices
            items={[
              refusal && {
                key: 'refused',
                tone: 'danger',
                slot: 'return-refused',
                title: refusedText,
                actions:
                  onChange &&
                  refusedRow &&
                  refusal.reason === 'PURCHASING_RETURN_OVER' &&
                  offered > 0 ? (
                    <Button
                      type='button'
                      size='sm'
                      variant='outline'
                      className='pointer-coarse:min-h-11'
                      onClick={() =>
                        setCell(refusedRow.key, 'qty', String(offered))
                      }
                    >
                      {t('purchasingReturns.form.take', {
                        qty: `${figure(offered)} ${unitName(refusedRow)}`,
                      })}
                    </Button>
                  ) : undefined,
              },
              !refusal &&
                source.draftInvoices.length > 0 && {
                  key: 'draftInvoice',
                  tone: 'info',
                  slot: 'return-draft-invoice',
                  title: t('purchasingReturns.form.draftInvoice'),
                  text: (
                    <span>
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
                    </span>
                  ),
                },
            ]}
          />
          <datalist id={listId}>
            {REASONS.map((reason) => (
              <option
                key={reason}
                value={t(`purchasingReturns.reasons.${reason}`)}
              />
            ))}
          </datalist>
          <ShortTable>
            <DocLines<LineDraft & { readonly id: string }>
              mode='edit'
              short
              shortCardColumns={['qty', 'returnReason']}
              cardLead={(row) =>
                t('purchasingReturns.form.returnableOf', {
                  qty: returnableText(row),
                }).toLocaleLowerCase(i18n.language)
              }
              tableId='purchasing.returnLines'
              rows={items.map((row) => ({ ...row, id: row.key }))}
              columns={shortColumns}
              rowErrors={rowErrors}
              renderCell={(row, column) =>
                column.key === 'item' ? (
                  <ShortItem
                    itemCode={row.values.itemCode ?? ''}
                    sub={cameFrom(row)}
                  >
                    <b
                      data-short-item-name
                      title={sourceOf(row).itemName ?? ''}
                    >
                      {sourceOf(row).itemName}
                    </b>
                  </ShortItem>
                ) : (
                  renderCell(row, column)
                )
              }
              cellDeps={[t, i18n.language, draft, preview, problems, onChange]}
              rowLabel={(_row, index) =>
                t('purchasingScreens.rowLabel', { number: index + 1 })
              }
              rowTitle={(row) => sourceOf(row).itemName ?? ''}
            />
          </ShortTable>
          {invoiced ? (
            <div data-slot='return-bill'>
              <ShortChoices
                label={t('purchasingReturns.bill.title')}
                value={supplierBills ? 'supplier' : 'buyer'}
                onChange={(by) => setValue('adjustmentBy', by)}
                options={(['supplier', 'buyer'] as const).map((by) => ({
                  value: by,
                  label: t(`purchasingReturns.bill.${by}`),
                  hint: billAbout(by),
                  disabled: !onChange,
                }))}
              />
            </div>
          ) : null}
          {receipt && source.owed !== null ? (
            <ShortPlan>{t('purchasingReturns.form.receiptNote')}</ShortPlan>
          ) : source.paid && source.owed !== null ? (
            <ShortPlan>{t('purchasingReturns.form.owedBackNote')}</ShortPlan>
          ) : null}
          {source.owed === null ? null : source.paid ? (
            <ShortTotals
              slot='return-money'
              cells={[
                {
                  key: 'goods',
                  label: t('purchasingReturns.money.goods'),
                  value: cell(worked?.goods),
                },
                taken > 0 && {
                  key: 'tax',
                  label: t('purchasingReturns.money.tax'),
                  value: cell(taken),
                },
              ]}
              total={{
                key: 'owedBack',
                label: t('purchasingReturns.form.owedBackTitle', {
                  supplier: source.supplierName ?? '',
                }),
                value: worked ? withUnit(worked.owedBack) : waiting,
              }}
            />
          ) : (
            <ShortTotals
              slot='return-money'
              cells={[
                {
                  key: 'before',
                  label: t('purchasingReturns.money.before'),
                  value: figure(source.owed),
                },
                {
                  key: 'goods',
                  label: t('purchasingReturns.money.goods'),
                  value: cell(worked?.goods, '−'),
                },
                !receipt &&
                  taken > 0 && {
                    key: 'tax',
                    label: t('purchasingReturns.money.tax'),
                    value: cell(taken, '−'),
                  },
                !receipt &&
                  supplierBills &&
                  !!worked &&
                  worked.taxLater > 0 && {
                    key: 'taxLater',
                    label: t('shortForms.returns.taxLater'),
                    value: figure(worked.taxLater),
                    muted: true,
                  },
                !!worked &&
                  worked.owedBack > 0 && {
                    key: 'owedBack',
                    label: t('purchasingReturns.money.owedBack'),
                    value: figure(worked.owedBack),
                  },
              ]}
              total={{
                key: 'left',
                label: t('purchasingReturns.money.left'),
                value: worked ? withUnit(worked.left) : waiting,
              }}
            />
          )}
        </ShortForm>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      data-slot='return-edit'
      className={cn(
        '@container/doc flex min-w-0 flex-1 flex-col',
        inRecord && FRAME_FILL_FLUSH,
      )}
    >
      <div className='flex min-w-0 flex-1 flex-col gap-4 px-3 py-4 @min-[40rem]/doc:px-6'>
        <DocErrorStrip errors={errors} />
        <div data-slot='return-fields' className={HEAD_ROW}>
          <DocField
            name='returnAgainst'
            label={t('purchasingReturns.fields.returnAgainst')}
            required
          >
            <SourceBox source={source} onReselect={onReselect} />
          </DocField>
          <DocField
            name='postingDate'
            label={t('purchasingReturns.fields.postingDate')}
            required
            error={problems.postingDate ?? problems.postingTime}
            htmlFor={`${idPrefix}-postingDate`}
          >
            <div className='flex min-w-0 gap-2'>
              {dateInput('postingDate')}
              {timeInput}
            </div>
          </DocField>
          {field('returnDocumentNo', textInput('returnDocumentNo'))}
          {field('collectedBy', textInput('collectedBy'))}
        </div>
        <DocView
          facts
          meta={returnFacts(t, {
            type: source.type,
            supplierName: source.supplierName,
            orders: source.orders,
            warehouses: source.lines.map((line) => line.warehouseName),
          })}
        />
        {lines}
        {bill || moneyCard ? (
          <ShortFoot note={bill ?? <span aria-hidden />} totals={moneyCard} />
        ) : null}
      </div>
      {bar ? (
        <DocBar
          shortcuts={!bar.pageSaves}
          errors={errors.length}
          onDiscard={bar.onDiscard}
          discardOnPhone
          send={send}
          sendInline
          busy={bar.busy}
          summary={t('purchasingReturns.form.count', { count: typed.length })}
          primary={{
            label: t('purchasingScreens.saveDraft'),
            shortcut: 'Ctrl S',
            onSelect: bar.onSave,
          }}
        />
      ) : null}
    </div>
  );
}
