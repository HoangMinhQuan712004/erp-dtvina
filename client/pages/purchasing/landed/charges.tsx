import { useTranslation } from '@nocobase/i18n/client';
import { Contact, FileText, Printer } from 'lucide-react';
import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { CatalogPicker } from '#components/catalog-picker';
import {
  DocDialog,
  DocLines,
  type DocLineColumn,
} from '#components/document-form';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { apiBase } from '#lib/brand-theme';
import { dayText } from '#lib/day-text';

import { NumberCell } from '../../accounting/invoices/number-cell.js';
import { formatAmount, type LineDraft } from '../../catalogs/form-model.js';
import { newLineKey, numberOf } from '../model.js';
import { useSettled } from '../shared-hooks.js';
import {
  blankCharge,
  CHARGE_TYPES,
  INVOICE_PATH,
  type InvoiceLineChoice,
  type PaySource,
} from './model.js';

/** Where a charge can be paid from at once; empty for who may not pay money, whose charges stay owed. */
// eslint-disable-next-line react-refresh/only-export-components -- helpers sit beside the cells that use them
export function usePaySources(active = true): readonly PaySource[] {
  const read = useListData<{ data: { rows: readonly PaySource[] } }>(
    'purchasing/landedCosts/paySources',
    { active, remember: true },
  );
  return read.data?.data.rows ?? [];
}

const OWED = 'owed';

/** The name of a source in a cell: "Tiền mặt", the bank ("Vietcombank", with four digits when two share it). */
// eslint-disable-next-line react-refresh/only-export-components -- helpers sit beside the cells that use them
export function sourceName(
  t: (key: string) => string,
  sources: readonly PaySource[],
  id: string,
): string {
  if (!id) return t('purchasingLanded.charges.owed');
  if (id === 'cash') return t('purchasingPay.cash');
  const one = sources.find((source) => source.id === id);
  return one?.short || one?.name || id;
}

interface ChargesTableProps {
  readonly rows: readonly LineDraft[];
  /** Absent: the charges are read. */
  readonly onChange?: (rows: readonly LineDraft[]) => void;
  readonly problems: Readonly<Record<string, string>>;
  readonly sources: readonly PaySource[];
  readonly idPrefix: string;
  readonly tableId: string;
  /** A voucher takes charges from invoices; a receipt only has them typed. */
  readonly fromInvoice?: () => void;
  /** The slip of a charge paid at once, by the id of its row. */
  readonly slipHref?: (rowId: string) => string;
  /** Where a confirmed charge still owed is paid: the new payment of its supplier; absent while it cannot be paid. */
  readonly payHref?: (supplier: string) => string;
  readonly supplierName?: (id: string) => string;
  /** The kind a new row starts with; empty makes the person choose (a receipt's charge is dropped while it has nothing). */
  readonly firstType?: string;
}

/**
 * The charges of a voucher or of a receipt (mocks `phan-bo-chi-phi-nhap` and `phieu-nhan-tren-phieu`): kind, who is paid,
 * from where, how much. Paid at once the payee is a name typed; still owed it is a supplier, whose debt it becomes.
 */
export function ChargesTable({
  rows,
  onChange,
  problems,
  sources,
  idPrefix,
  tableId,
  fromInvoice,
  slipHref,
  payHref,
  supplierName,
  firstType = 'transport',
}: ChargesTableProps): ReactElement {
  const { t, i18n } = useTranslation();
  const edit = onChange !== undefined;
  const typeLabel = (value: string): string =>
    t(`purchasingLanded.chargeType.${value || 'other'}`);
  const set = (key: string, name: string, value: string): void =>
    onChange?.(
      rows.map((row) =>
        row.key === key
          ? { ...row, values: { ...row.values, [name]: value } }
          : row,
      ),
    );
  const errorOf = (index: number, name: string): string | undefined =>
    problems[`lines.charges.${index}.${name}`];
  const rowErrors: Record<string, string> = {};
  rows.forEach((row, index) => {
    const found = Object.entries(problems).find(([path]) =>
      path.startsWith(`lines.charges.${index}.`),
    );
    if (found) rowErrors[row.key] = found[1];
  });
  const sourceItems = useMemo(
    () => [
      { value: OWED, label: t('purchasingLanded.charges.owed') },
      ...sources.map((source) => ({
        value: source.id,
        label: sourceName(t, sources, source.id),
      })),
    ],
    [sources, t],
  );

  const columns: DocLineColumn[] = [
    {
      key: 'type',
      header: t('purchasingLanded.charges.type'),
      role: 'name',
      required: true,
    },
    {
      key: 'payee',
      header: t('purchasingLanded.charges.payee'),
      role: 'text',
    },
    {
      key: 'source',
      header: t('purchasingLanded.charges.source'),
      role: 'text',
    },
    {
      key: 'amount',
      header: t('purchasingLanded.charges.amount'),
      role: 'amount',
      width: '9.5rem',
      required: true,
    },
  ];

  const typeCell = (row: LineDraft, index: number): ReactNode =>
    edit ? (
      <Select
        value={row.values.chargeType || null}
        onValueChange={(next) => set(row.key, 'chargeType', String(next))}
        items={CHARGE_TYPES.map((value) => ({
          value,
          label: typeLabel(value),
        }))}
      >
        <SelectTrigger
          aria-label={t('purchasingLanded.charges.type')}
          aria-invalid={Boolean(errorOf(index, 'chargeType')) || undefined}
          className='w-full min-w-0 pointer-coarse:h-11'
        >
          <SelectValue placeholder={t('purchasingLanded.charges.pickType')} />
        </SelectTrigger>
        <SelectContent>
          {CHARGE_TYPES.map((value) => (
            <SelectItem key={value} value={value}>
              {typeLabel(value)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    ) : (
      <span>{typeLabel(row.values.chargeType)}</span>
    );

  const payeeCell = (row: LineDraft, index: number): ReactNode => {
    const invoice = row.values.sourceKind === 'invoice';
    const owed = !row.values.paymentSource;
    if (invoice)
      return (
        <span className='break-words'>
          {row.values.supplierName ||
            (row.values.supplier && supplierName
              ? supplierName(row.values.supplier)
              : '')}
        </span>
      );
    if (!edit)
      return (
        <span className='break-words'>
          {row.values.supplier && supplierName
            ? supplierName(row.values.supplier)
            : row.values.payeeName}
        </span>
      );
    if (owed)
      return (
        <div data-doc-field={`lines.charges.${index}.supplier`}>
          <CatalogPicker
            id={`${idPrefix}-supplier-${row.key}`}
            label={t('purchasingLanded.charges.payee')}
            noun={t('purchasingPay.supplierNoun')}
            source='documents/purchaseInvoice/options/supplier'
            icon={Contact}
            tone='blue'
            bare
            clamp={1}
            placeholder={t('purchasingLanded.charges.pickSupplier')}
            value={row.values.supplier || null}
            invalid={Boolean(errorOf(index, 'supplier'))}
            onChange={(next) => set(row.key, 'supplier', next ?? '')}
          />
        </div>
      );
    return (
      <Input
        value={row.values.payeeName ?? ''}
        onChange={(event) => set(row.key, 'payeeName', event.target.value)}
        maxLength={255}
        aria-label={t('purchasingLanded.charges.payee')}
        placeholder={t('purchasingLanded.charges.payeeHint')}
        className='w-full min-w-0 text-left pointer-coarse:h-11'
      />
    );
  };

  const sourceCell = (row: LineDraft, index: number): ReactNode => {
    if (row.values.sourceKind === 'invoice')
      return (
        <Link
          to={`${INVOICE_PATH}/${encodeURIComponent(row.values.purchaseInvoice ?? '')}`}
          className='font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5'
        >
          {t('purchasingLanded.charges.invoiceNo', {
            number: row.values.invoiceNumber ?? '',
          })}
        </Link>
      );
    // A source this person cannot choose (no right to pay, or a closed bank account) stays as it is, read only.
    const kept =
      Boolean(row.values.paymentSource) &&
      !sources.some((source) => source.id === row.values.paymentSource);
    if (!edit || kept)
      return (
        <span className='flex flex-wrap items-center gap-x-2'>
          <span>{sourceName(t, sources, row.values.paymentSource ?? '')}</span>
          {row.values.paymentNumber && slipHref ? (
            <a
              href={`${apiBase()}/${slipHref(row.key)}`}
              target='_blank'
              rel='noreferrer'
              className='inline-flex items-center gap-1 text-13 font-medium text-primary underline-offset-4 hover:underline'
            >
              <Printer aria-hidden className='size-3.5' />
              {row.values.paymentNumber}
            </a>
          ) : null}
          {!row.values.paymentSource && row.values.supplier && payHref ? (
            <Link
              to={payHref(row.values.supplier)}
              className='inline-flex items-center rounded-md border border-border px-2 py-0.5 text-13 font-medium text-primary hover:bg-accent pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:px-3'
            >
              {t('purchasingLanded.charges.payNow')}
            </Link>
          ) : null}
        </span>
      );
    return (
      <Select
        value={row.values.paymentSource || OWED}
        onValueChange={(next) =>
          set(row.key, 'paymentSource', next === OWED ? '' : String(next))
        }
        items={sourceItems}
      >
        <SelectTrigger
          aria-label={t('purchasingLanded.charges.source')}
          aria-invalid={Boolean(errorOf(index, 'paymentSource')) || undefined}
          className='w-full min-w-0 pointer-coarse:h-11'
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {sourceItems.map((one) => (
            <SelectItem key={one.value} value={one.value}>
              {one.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  };

  const amountCell = (row: LineDraft, index: number): ReactNode => {
    if (!edit)
      return (
        <span className='font-semibold tabular-nums'>
          {formatAmount(row.values.amount ?? '', i18n.language)}
        </span>
      );
    const left = numberOf(row.values.available);
    return (
      <div className='flex flex-col items-end gap-0.5'>
        <NumberCell
          value={row.values.amount ?? ''}
          onChange={(next) => set(row.key, 'amount', next)}
          unit='money'
          column='amount'
          label={t('purchasingLanded.charges.amount')}
          placeholder='0'
          invalid={Boolean(errorOf(index, 'amount'))}
          className='w-full min-w-0 pointer-coarse:h-11'
        />
        {row.values.sourceKind === 'invoice' && left > 0 ? (
          <span className='text-12 text-muted-foreground tabular-nums'>
            {t('purchasingLanded.charges.left', {
              amount: formatAmount(String(left), i18n.language),
            })}
          </span>
        ) : null}
      </div>
    );
  };

  const cell = (
    row: LineDraft,
    column: DocLineColumn,
    index: number,
  ): ReactNode => {
    switch (column.key) {
      case 'type':
        return typeCell(row, index);
      case 'payee':
        return payeeCell(row, index);
      case 'source':
        return sourceCell(row, index);
      default:
        return amountCell(row, index);
    }
  };

  const add = (): void =>
    onChange?.([
      ...rows,
      {
        ...blankCharge(newLineKey(rows.length)),
        values: {
          ...blankCharge('').values,
          chargeType: firstType,
        },
      },
    ]);
  return (
    <DocLines<LineDraft & { readonly id: string }>
      mode={edit ? 'edit' : 'view'}
      tableId={tableId}
      rows={rows.map((row) => ({ ...row, id: row.key }))}
      columns={columns}
      rowErrors={rowErrors}
      renderCell={(row, column, index, layout) =>
        layout === 'card' && column.key === 'type'
          ? typeCell(row, index)
          : cell(row, column, index)
      }
      cardBody={(row, index) => (
        <div className='grid gap-2 text-13'>
          {(['payee', 'source', 'amount'] as const).map((key) => (
            <div key={key} className='grid gap-1'>
              <span className='text-12 text-muted-foreground'>
                {t(`purchasingLanded.charges.${key}`)}
              </span>
              {cell(row, { key } as DocLineColumn, index)}
            </div>
          ))}
        </div>
      )}
      cellDeps={[t, i18n.language, problems, sources, edit, supplierName]}
      addLabel={edit ? t('purchasingLanded.charges.add') : undefined}
      onAdd={edit ? add : undefined}
      addExtra={
        edit && fromInvoice ? (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='text-primary pointer-coarse:min-h-11'
            onClick={fromInvoice}
          >
            <FileText data-icon='inline-start' />
            {t('purchasingLanded.charges.fromInvoice')}
          </Button>
        ) : null
      }
      onRemove={
        edit
          ? (row) => onChange?.(rows.filter((one) => one.key !== row.id))
          : undefined
      }
      rowLabel={(_row, index) =>
        t('purchasingLanded.charges.rowLabel', { number: index + 1 })
      }
      rowTitle={(row) => typeLabel(row.values.chargeType)}
    />
  );
}

/** "Lấy từ hoá đơn": the cost lines of confirmed invoices with something left to share, to tick. */
export function InvoiceLinesDialog({
  open,
  voucher,
  taken,
  onClose,
  onTake,
}: {
  readonly open: boolean;
  readonly voucher?: string;
  /** The invoice lines the voucher already has. */
  readonly taken: ReadonlySet<string>;
  readonly onClose: () => void;
  readonly onTake: (lines: readonly InvoiceLineChoice[]) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const [typed, setTyped] = useState('');
  const q = useSettled(typed.trim());
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const read = useListData<{ data: { rows: readonly InvoiceLineChoice[] } }>(
    `purchasing/landedCosts/invoiceLines?${new URLSearchParams({
      ...(q ? { q } : {}),
      ...(voucher ? { voucher } : {}),
    }).toString()}`,
    { active: open, keepPreviousData: true },
  );
  const rows = (read.data?.data.rows ?? []).filter(
    (row) => !taken.has(row.invoiceItemId),
  );
  const toggle = (id: string): void =>
    setChosen((before) => {
      const next = new Set(before);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <DocDialog
      open={open}
      onClose={onClose}
      size='lg'
      kind={t('purchasingLanded.kind')}
      title={t('purchasingLanded.invoices.title')}
      note={t('purchasingLanded.invoices.note')}
      primary={{
        label: t('purchasingLanded.invoices.take', { count: chosen.size }),
        disabled: chosen.size === 0,
        onSelect: () => {
          onTake(rows.filter((row) => chosen.has(row.invoiceItemId)));
          setChosen(new Set());
        },
      }}
    >
      <div className='grid gap-3'>
        <Input
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          placeholder={t('purchasingLanded.invoices.search')}
          aria-label={t('purchasingLanded.invoices.search')}
          className='pointer-coarse:h-11'
        />
        {!read.data && !read.error ? (
          <Skeleton className='h-24 w-full' />
        ) : rows.length ? (
          <ul
            className='max-h-[50vh] divide-y overflow-y-auto rounded-lg border'
            data-slot='landed-invoice-lines'
          >
            {rows.map((row) => (
              <li key={row.invoiceItemId}>
                <label
                  className={cn(
                    'flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2 text-13 hover:bg-muted',
                    chosen.has(row.invoiceItemId) && 'bg-primary/5',
                  )}
                >
                  <Checkbox
                    checked={chosen.has(row.invoiceItemId)}
                    onCheckedChange={() => toggle(row.invoiceItemId)}
                  />
                  <span className='min-w-0 flex-1'>
                    <span className='block font-medium break-words'>
                      {row.itemName}
                    </span>
                    <span className='block text-12 text-muted-foreground'>
                      {t('purchasingLanded.invoices.of', {
                        number: row.number,
                        supplier: row.supplierName,
                        date: dayText(row.date),
                      })}
                    </span>
                  </span>
                  <span className='text-right tabular-nums'>
                    <span className='block font-semibold'>
                      {formatAmount(String(row.available), i18n.language)}
                    </span>
                    <span className='block text-12 text-muted-foreground'>
                      {t('purchasingLanded.invoices.available')}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className='py-4 text-center text-13 text-muted-foreground'>
            {t('purchasingLanded.invoices.empty')}
          </p>
        )}
      </div>
    </DocDialog>
  );
}

/** The rows a pick of invoice lines adds: the amount is what the line still has to give. */
// eslint-disable-next-line react-refresh/only-export-components -- helpers sit beside the cells that use them
export function chargesFromInvoice(
  rows: readonly LineDraft[],
  lines: readonly InvoiceLineChoice[],
): LineDraft[] {
  const made = lines.map((line) => ({
    key: `invoice-${line.invoiceItemId}`,
    values: {
      chargeType: 'transport',
      sourceKind: 'invoice',
      purchaseInvoice: line.invoiceId,
      purchaseInvoiceItem: line.invoiceItemId,
      invoiceNumber: line.number,
      supplier: line.supplier ?? '',
      supplierName: line.supplierName,
      paymentSource: '',
      description: line.itemName,
      available: String(line.available),
      amount: String(line.available),
    },
  }));
  // A blank row the person has not typed in is replaced by what is taken.
  const kept = rows.filter(
    (row) =>
      numberOf(row.values.amount) ||
      row.values.sourceKind === 'invoice' ||
      row.values.payeeName ||
      row.values.supplier,
  );
  return [...kept, ...made];
}
