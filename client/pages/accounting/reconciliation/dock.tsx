import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, Landmark, Link2, Scale, Trash2 } from 'lucide-react';
import { type ReactElement } from 'react';
import { cn } from 'cn';

import type { AccountingControls } from '#components/accounting-document/frozen-controls';
import { FrozenDateNote } from '#components/accounting-document/frozen-date';
import { PickField } from '#components/accounting-report/filters';
import { DatePicker } from '#components/date-picker';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { usePhone } from '#components/list-toolbar';

import { formatAmount } from '../../catalogs/form-model.js';
import {
  capOf,
  invoiceKey,
  isReturnSource,
  paymentKey,
  todayText,
  type InvoiceRow,
  type Pair,
  type PaymentRow,
} from './model.js';
import type { PairProblem } from './problems.js';

/**
 * The block at the bottom of the tool (docs/design/accounting-ui.md, "Làm lại 3", "Đối trừ công nợ"), the one place where
 * what is ticked is counted and where the buttons are. Nothing ticked: a line that says what to tick. Ticked on both sides:
 * the figures and one primary button, "Ghép 1 hoá đơn với 1 thanh toán". Paired: the pairs (the amount of each, the day
 * of the credit or debit note of a return invoice), and the primary button becomes "Đối trừ <amount>" with "Ghép lại"
 * beside it as the secondary one. A button is never greyed: a refusal is said here, in words, beside the pair it is about.
 * On a phone the block is one row and the pairs are the third tab.
 */
export function ReconDock({
  can,
  invoiceCount,
  invoiceTotal,
  paymentCount,
  paymentTotal,
  canPair,
  pairInvoices,
  pairPayments,
  pairs,
  payments,
  invoices,
  controls,
  pairing,
  applying,
  notice,
  problem,
  onPair,
  onApply,
  onAmount,
  onNoteDate,
  onCostCenter,
  onRemove,
}: {
  readonly can: boolean;
  readonly invoiceCount: number;
  readonly invoiceTotal: number;
  readonly paymentCount: number;
  readonly paymentTotal: number;
  /** Both lists have rows to give (a side with nothing ticked gives all of its rows, as ERPNext's Allocate). */
  readonly canPair: boolean;
  readonly pairInvoices: number;
  readonly pairPayments: number;
  readonly pairs: readonly Pair[];
  readonly payments: ReadonlyMap<string, PaymentRow>;
  readonly invoices: ReadonlyMap<string, InvoiceRow>;
  readonly controls: AccountingControls;
  readonly pairing: boolean;
  readonly applying: boolean;
  /** What the server said about the last try (a refusal, or how far it got). */
  readonly notice?: {
    readonly tone: 'error' | 'partial';
    readonly text: string;
  };
  readonly problem?: PairProblem;
  readonly onPair: () => void;
  readonly onApply: () => void;
  readonly onAmount: (index: number, value: string) => void;
  readonly onNoteDate: (index: number, value: string) => void;
  readonly onCostCenter: (index: number, value: string) => void;
  readonly onRemove: (index: number) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const phone = usePhone();
  const money = (value: number) => formatAmount(String(value), i18n.language);
  const paired = pairs.length > 0;
  const willApply = pairs.reduce((sum, row) => sum + row.allocatedAmount, 0);
  const picked = invoiceCount > 0 || paymentCount > 0;

  const problemText = (() => {
    if (!problem) return undefined;
    if (problem.kind === 'zero')
      return t('accountingReconciliation.problem.zero');
    const row = pairs[problem.index];
    if (!row) return undefined;
    if (problem.kind === 'over')
      return t('accountingReconciliation.problem.over', {
        max: money(
          capOf(payments.get(paymentKey(row)), invoices.get(invoiceKey(row))),
        ),
      });
    return t('accountingReconciliation.problem.frozen');
  })();

  const strip = phone ? (
    <span
      data-slot='dock-selected'
      className='min-w-0 flex-1 text-sm tabular-nums'
    >
      {picked
        ? t('accountingReconciliation.selected.phone', {
            invoices: money(invoiceTotal),
            payments: money(paymentTotal),
          })
        : t('accountingReconciliation.selected.none')}
    </span>
  ) : picked ? (
    <span
      data-slot='dock-selected'
      className='flex min-w-0 flex-1 flex-wrap items-baseline gap-x-5 gap-y-1 text-sm'
    >
      <span>
        {t('accountingReconciliation.selected.invoices', {
          count: invoiceCount,
        })}{' '}
        <b data-total='invoices' className='tabular-nums'>
          {money(invoiceTotal)}
        </b>
      </span>
      <span>
        {t('accountingReconciliation.selected.payments', {
          count: paymentCount,
        })}{' '}
        <b data-total='payments' className='tabular-nums'>
          {money(paymentTotal)}
        </b>
      </span>
      <span>
        {t('accountingReconciliation.selected.difference')}{' '}
        <b data-total='difference' className='tabular-nums'>
          {money(invoiceTotal - paymentTotal)}
        </b>
      </span>
    </span>
  ) : (
    <span
      data-slot='dock-selected'
      className='min-w-0 flex-1 text-sm text-muted-foreground'
    >
      {t('accountingReconciliation.selected.none')}
    </span>
  );

  const buttons = can ? (
    paired ? (
      <>
        {phone ? null : (
          <Button
            type='button'
            variant='secondary'
            disabled={pairing}
            onClick={onPair}
            data-action='pair'
            className='pointer-coarse:min-h-11'
          >
            <Link2 aria-hidden />
            {t('accountingReconciliation.pairAgain')}
          </Button>
        )}
        <Button
          type='button'
          aria-busy={applying || undefined}
          onClick={onApply}
          data-action='apply'
          className='pointer-coarse:min-h-11'
        >
          <Scale aria-hidden />
          {willApply > 0
            ? t('accountingReconciliation.applyAmount', {
                amount: money(willApply),
              })
            : t('accountingReconciliation.apply')}
          <kbd className='ml-1 hidden text-[11px] font-normal opacity-70 pointer-fine:inline'>
            Ctrl Enter
          </kbd>
        </Button>
      </>
    ) : canPair ? (
      <Button
        type='button'
        aria-busy={pairing || undefined}
        onClick={onPair}
        data-action='pair'
        className='pointer-coarse:min-h-11'
      >
        <Link2 aria-hidden />
        {phone
          ? t('accountingReconciliation.pair')
          : t('accountingReconciliation.pairCount', {
              invoices: pairInvoices,
              payments: pairPayments,
            })}
        <kbd className='ml-1 hidden text-[11px] font-normal opacity-70 pointer-fine:inline'>
          Ctrl Enter
        </kbd>
      </Button>
    ) : null
  ) : null;

  return (
    <div
      data-slot='recon-dock'
      data-stage={paired ? 'apply' : canPair ? 'pair' : 'pick'}
      className='sticky bottom-0 z-10 flex min-w-0 flex-col gap-2 rounded-lg border bg-popover px-3 py-2 shadow-md max-md:bottom-0'
    >
      {notice ? (
        <p
          role='alert'
          data-slot={
            notice.tone === 'partial' ? 'partial-note' : 'reconcile-failure'
          }
          className='flex items-start gap-2 text-[13px] text-destructive'
        >
          <CircleAlert aria-hidden className='mt-0.5 size-4 shrink-0' />
          <span className='min-w-0'>{notice.text}</span>
        </p>
      ) : null}
      {paired && !phone ? (
        <PairList
          pairs={pairs}
          payments={payments}
          invoices={invoices}
          controls={controls}
          problem={problem}
          onAmount={onAmount}
          onNoteDate={onNoteDate}
          onCostCenter={onCostCenter}
          onRemove={onRemove}
        />
      ) : null}
      {problemText && (phone || problem?.kind === 'zero') ? (
        <p role='alert' className='text-[13px] text-destructive'>
          {problemText}
        </p>
      ) : null}
      <div className='flex min-w-0 flex-wrap items-center gap-x-5 gap-y-2'>
        {strip}
        {buttons ? (
          <span className='ml-auto flex shrink-0 items-center gap-2'>
            {buttons}
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** The pairs of a phone's third tab and of the dock: the same list, drawn where the layout gives it room. */
export function PairList({
  pairs,
  payments,
  invoices,
  controls,
  problem,
  onAmount,
  onNoteDate,
  onCostCenter,
  onRemove,
  className,
}: {
  readonly pairs: readonly Pair[];
  readonly payments: ReadonlyMap<string, PaymentRow>;
  readonly invoices: ReadonlyMap<string, InvoiceRow>;
  readonly controls: AccountingControls;
  readonly problem?: PairProblem;
  readonly onAmount: (index: number, value: string) => void;
  readonly onNoteDate: (index: number, value: string) => void;
  readonly onCostCenter: (index: number, value: string) => void;
  readonly onRemove: (index: number) => void;
  readonly className?: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  return (
    <div
      data-slot='pair-table'
      className={cn(
        'flex min-w-0 flex-col gap-2 overflow-y-auto',
        className ?? 'max-h-[min(38dvh,19rem)]',
      )}
    >
      <p className='text-xs text-muted-foreground'>
        {t('accountingReconciliation.pairsHint')}
      </p>
      {pairs.map((row, index) => {
        const payment = payments.get(paymentKey(row));
        const invoice = invoices.get(invoiceKey(row));
        const over =
          problem?.kind === 'over' && problem.index === index
            ? true
            : row.allocatedAmount > capOf(payment, invoice);
        const frozen = problem?.kind === 'frozen' && problem.index === index;
        return (
          <div
            key={`${paymentKey(row)}|${invoiceKey(row)}`}
            data-slot='pair-row'
            className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-md border px-3 py-2 text-sm'
          >
            <span className='flex min-w-0 flex-1 basis-56 items-center gap-2 font-medium tabular-nums'>
              <span className='truncate'>
                {invoice?.invoiceLabel ?? row.invoiceNumber}
              </span>
              <span aria-hidden className='text-muted-foreground'>
                →
              </span>
              <span className='truncate'>
                {payment?.referenceNumber ?? row.referenceName}
              </span>
            </span>
            <span data-slot='pair-cost-center' className='min-w-0 basis-52'>
              <PickField
                label={t('accountingReconciliation.columns.costCenter')}
                noun={t('accountingReconciliation.filters.costCenterNoun')}
                source='accounting/options/costCenter'
                value={row.costCenter ?? ''}
                onChange={(id) => onCostCenter(index, id)}
                icon={Landmark}
                emptyText={t('accountingReconciliation.columns.costCenter')}
                clamp={1}
                className='w-full'
              />
            </span>
            <span className='flex flex-col items-end gap-1'>
              <span className='relative block w-44'>
                <Input
                  id={`pair-amount-${index}`}
                  aria-label={t('accountingReconciliation.columns.allocated')}
                  aria-invalid={over || undefined}
                  inputMode='decimal'
                  autoComplete='off'
                  className='pr-8 text-right tabular-nums pointer-coarse:h-11'
                  defaultValue={String(row.allocatedAmount)}
                  onChange={(event) => onAmount(index, event.target.value)}
                />
                <span
                  aria-hidden
                  className='pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground'
                >
                  ₫
                </span>
              </span>
              {over ? (
                <span role='alert' className='text-xs text-destructive'>
                  {t('accountingReconciliation.problem.over', {
                    max: formatAmount(
                      String(capOf(payment, invoice)),
                      i18n.language,
                    ),
                  })}
                </span>
              ) : null}
            </span>
            <Button
              type='button'
              variant='ghost'
              size='icon'
              aria-label={t('accountingReconciliation.removePair')}
              className='pointer-coarse:size-11'
              onClick={() => onRemove(index)}
            >
              <Trash2 aria-hidden />
            </Button>
            {isReturnSource(row.referenceType) ? (
              <span
                data-slot='note-date'
                className='flex min-w-0 basis-full flex-wrap items-center gap-x-3 gap-y-1'
              >
                <label
                  htmlFor={`pair-note-date-${index}`}
                  className='text-xs text-muted-foreground'
                >
                  {t(
                    row.referenceType === 'salesInvoice'
                      ? 'accountingReconciliation.noteDateSales'
                      : 'accountingReconciliation.noteDatePurchase',
                  )}
                </label>
                <DatePicker
                  id={`pair-note-date-${index}`}
                  value={row.debitOrCreditNotePostingDate ?? ''}
                  label={t('accountingReconciliation.noteDate')}
                  clearable={false}
                  onChange={(value) => onNoteDate(index, value || todayText())}
                />
                <span
                  data-invalid={frozen || undefined}
                  className={cn(frozen && 'font-semibold')}
                >
                  <FrozenDateNote
                    posting={row.debitOrCreditNotePostingDate ?? ''}
                    controls={controls}
                  />
                </span>
              </span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
