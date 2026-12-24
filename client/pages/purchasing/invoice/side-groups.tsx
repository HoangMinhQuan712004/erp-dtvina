import { useTranslation } from '@nocobase/i18n/client';
import { Plus } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import type { LedgerPreview } from '#components/accounting-document/ledger';
import { DocField } from '#components/document-form';
import { FigureRow, PropertyGroup } from '#components/record-frame/groups';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';

import { amountOf, plain } from '../../accounting/invoices/calc.js';
import type { FieldKit } from '../../accounting/invoices/doc-fields.js';
import { NumberCell } from '../../accounting/invoices/number-cell.js';
import {
  shownValue,
  type InvoiceTotalsView,
} from '../../accounting/invoices/totals.js';
import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';
import { formatAmount } from '../../catalogs/form-model.js';

/** A payment of the supplier that may still be set against a purchase invoice. */
interface Advance {
  readonly id: string;
  readonly referenceType: string;
  readonly referenceRow?: string | null;
  readonly number?: string | null;
  readonly remarks?: string | null;
  readonly unallocatedAmount: number;
}

const advanceKey = (type: unknown, name: unknown): string =>
  `${String(type)}:${String(name)}`;

/**
 * "Trừ tiền đã trả trước" (mock "Hoá đơn từ phiếu"): one figure the buyer may change. It is spread over the supplier's
 * payments, oldest first, and then stays as typed instead of being taken again on every save. Nothing shows while the
 * invoice has no payment to take from.
 */
export function AdvanceRow({
  rows,
  draft,
  onCommit,
  path,
  total,
  idPrefix,
  words,
  auto = false,
}: {
  /** Another document's words for this row. */
  readonly words?: string;
  /** The server takes all there is when it saves (`allocateAdvancesAutomatically`): the box says what that will be. */
  readonly auto?: boolean;
  readonly rows: readonly LineDraft[];
  readonly draft: () => CatalogDraft;
  readonly onCommit: (draft: CatalogDraft) => void;
  /** Where the supplier's payments are read; empty for an invoice not saved yet. */
  readonly path: string;
  readonly total: number;
  readonly idPrefix: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const { data } = useListData<{ data: Advance[] }>(path, {
    active: Boolean(path),
  });
  const available = data?.data ?? [];
  if (!rows.length && !available.length) return null;
  const label = words ?? t('purchasingScreens.invoice.side.advance');
  const id = `${idPrefix}-advance`;
  const sum = rows.reduce(
    (all, row) => all + amountOf(row.values.allocatedAmount),
    0,
  );
  const spread = (typed: string): void => {
    const now = draft();
    const taken = now.lines.advances ?? [];
    const known = new Set(
      taken.map((row) =>
        advanceKey(row.values.referenceType, row.values.referenceName),
      ),
    );
    const all: LineDraft[] = [
      ...taken,
      ...available
        .filter((item) => !known.has(advanceKey(item.referenceType, item.id)))
        .map((item) => ({
          key: `advance-${item.id}`,
          values: {
            referenceType: item.referenceType,
            referenceName: item.id,
            referenceRow: item.referenceRow ?? '',
            remarks: item.number ?? item.remarks ?? '',
            advanceAmount: plain(item.unallocatedAmount),
            allocatedAmount: '0',
          },
        })),
    ];
    let left = Math.min(Math.max(0, amountOf(typed)), Math.max(0, total));
    const next = all.flatMap((row) => {
      const take = Math.min(amountOf(row.values.advanceAmount), left);
      left -= take;
      return take > 0
        ? [{ ...row, values: { ...row.values, allocatedAmount: plain(take) } }]
        : [];
    });
    onCommit({
      ...now,
      values: { ...now.values, allocateAdvancesAutomatically: 'false' },
      lines: { ...now.lines, advances: next },
    });
  };
  const held = available.reduce((all, item) => all + item.unallocatedAmount, 0);
  return (
    <DocField name='totalAdvance' label={label} htmlFor={id}>
      <NumberCell
        id={id}
        label={label}
        unit='money'
        value={plain(auto ? Math.min(Math.max(total, 0), held) : sum)}
        onChange={spread}
      />
    </DocField>
  );
}

/** What there is paid ahead to take from, said small beside the box's label. */
export function AdvanceHeld({
  path,
}: {
  readonly path: string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const { data } = useListData<{ data: Advance[] }>(path, {
    active: Boolean(path),
  });
  const held = (data?.data ?? []).reduce(
    (all, item) => all + item.unallocatedAmount,
    0,
  );
  return held > 0 ? (
    <span className='ml-2 font-normal whitespace-nowrap'>
      {t('shortForms.view.advanceHeld', {
        amount: formatAmount(String(held), i18n.language),
      })}
    </span>
  ) : null;
}

/**
 * "Tiền" of a purchase invoice (mock): the goods, each tax, the total, what was paid before and what is left. Everything
 * that changes these figures but is seldom touched is a row of "Khác".
 */
export function PurchaseMoney({
  kit,
  totals,
  money,
  goods,
  foreignCode,
  baseTotal,
  rateDate,
  rateMissing,
  advance,
  onAddTax,
  buyingList = false,
  children,
}: {
  readonly kit: FieldKit;
  readonly totals: InvoiceTotalsView;
  readonly money: (value: number) => string;
  /** The goods before tax. */
  readonly goods: number;
  readonly foreignCode?: string;
  readonly baseTotal: number;
  readonly rateDate?: ReactNode;
  readonly rateMissing: boolean;
  readonly advance: ReactNode;
  /** Set while there is no tax row yet. */
  readonly onAddTax?: () => void;
  /** A buying list: one figure, what is paid to the seller (the mock shows no goods row, no owed row). */
  readonly buyingList?: boolean;
  readonly children?: ReactNode;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const inCurrency = (text: string): string =>
    foreignCode ? `${text} ${foreignCode}` : text;
  const paid = totals.lines.some((line) => line.key === 'paid');
  const advanced = totals.lines.some((line) => line.key === 'advance');
  const lines = totals.lines.filter(
    (line) => !['total', 'netTotal', 'advance', 'paid'].includes(line.key),
  );
  const paidLine = totals.lines.find((line) => line.key === 'paid');
  const owed = totals.outstanding ?? totals.total;
  return (
    <div id='doc-totals' data-slot='doc-totals'>
      <PropertyGroup title={t('accountingInvoice.groupMoney')}>
        {foreignCode ? (
          <>
            {kit.head('currency')}
            {kit.head('conversionRate', {
              sub: t('accounting.invoiceFx.rateSub', {
                from: foreignCode,
                to: t('purchasingScreens.currency'),
              }),
              hint: rateDate,
              error: rateMissing
                ? t('docs.errors.ACCOUNTING_FX_RATE_MISSING')
                : undefined,
            })}
          </>
        ) : null}
        {buyingList ? null : (
          <FigureRow
            name='goods'
            label={t('purchasingScreens.invoice.side.goods')}
            value={inCurrency(money(goods))}
          />
        )}
        {lines.map((line) => (
          <FigureRow
            key={line.key}
            name={line.key}
            label={
              line.text
                ? line.label
                : t(`accountingInvoice.totals.${line.label}`)
            }
            value={inCurrency(money(shownValue(line)))}
            tone={line.tone}
          />
        ))}
        {onAddTax ? (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='-ml-2.5 justify-self-start pointer-coarse:min-h-11'
            onClick={onAddTax}
          >
            <Plus aria-hidden />
            {t('accountingInvoice.taxesEditor.add')}
          </Button>
        ) : null}
        {foreignCode && baseTotal ? (
          <FigureRow
            label={t('accounting.invoiceFx.baseTotal')}
            value={`${formatAmount(String(baseTotal), i18n.language)} ${t('purchasingScreens.currency')}`}
          />
        ) : null}
        <FigureRow
          big={buyingList || !(advanced || paid)}
          name='total'
          label={t(
            buyingList
              ? 'purchasingScreens.invoice.buyingList.payTo'
              : 'purchasingScreens.invoice.side.total',
          )}
          value={inCurrency(money(totals.total))}
        />
        {advance}
        {paidLine && !buyingList ? (
          <FigureRow
            name='paid'
            label={t('accountingInvoice.totals.paid')}
            value={inCurrency(money(shownValue(paidLine)))}
          />
        ) : null}
        {(advanced || paid) && !buyingList ? (
          <FigureRow
            big
            name='outstanding'
            label={t('purchasingScreens.invoice.side.owed')}
            value={inCurrency(money(owed))}
          />
        ) : null}
      </PropertyGroup>
      {children}
    </div>
  );
}

/** "Bút toán khi xác nhận" of a saved draft: what approving would write; nothing while approval would be refused. */
export function EntriesPreview({
  path,
}: {
  readonly path: string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const { data } = useListData<{ data: Partial<LedgerPreview> }>(path, {
    active: Boolean(path),
  });
  const lines = path ? (data?.data.lines ?? []) : [];
  if (!lines.length) return null;
  return (
    <PropertyGroup title={t('purchasingScreens.invoice.side.entries')}>
      {lines.map((line, index) => (
        <FigureRow
          // eslint-disable-next-line react/no-array-index-key, @eslint-react/no-array-index-key -- two lines may name one account; the list never reorders
          key={`${line.account}-${index}`}
          label={[
            t(
              line.debit
                ? 'purchasingScreens.invoice.side.debit'
                : 'purchasingScreens.invoice.side.credit',
            ),
            line.accountNumber,
            line.accountName,
          ]
            .filter(Boolean)
            .join(' ')}
          value={formatAmount(String(line.debit || line.credit), i18n.language)}
        />
      ))}
    </PropertyGroup>
  );
}
