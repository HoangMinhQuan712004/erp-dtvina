import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import {
  useLedgerEntries,
  useLedgerPreview,
  type LedgerLineView,
} from '#components/accounting-document/ledger';
import { PropertyGroup } from '#components/record-frame/groups';
import { useFeatureOff } from '#lib/features';

import { formatAmount } from '../../catalogs/form-model.js';

/** Several lines of one account on one side are one row, so the preview reads as the entry a person would write. */
function rowsOf(lines: readonly LedgerLineView[]): {
  readonly key: string;
  readonly side: 'debit' | 'credit';
  readonly account: string;
  readonly amount: number;
}[] {
  const rows = new Map<
    string,
    { side: 'debit' | 'credit'; account: string; amount: number }
  >();
  for (const line of lines) {
    for (const side of ['debit', 'credit'] as const) {
      const amount = line[side];
      if (!amount) continue;
      const account = [line.accountNumber, line.accountName]
        .filter(Boolean)
        .join(' ');
      const key = `${side}:${account}`;
      const row = rows.get(key);
      if (row) row.amount += amount;
      else rows.set(key, { side, account, amount });
    }
  }
  // Debit lines first, then credit, as an entry is written (Map keeps the order within a side).
  return [...rows]
    .map(([key, row]) => ({ key, ...row }))
    .sort((a, b) => Number(a.side === 'credit') - Number(b.side === 'credit'));
}

/**
 * "Bút toán khi xác nhận" in the right column of a sales invoice draft (mock hoa-don-kiem-xuat): what approving would enter, read
 * from the saved draft without writing. A draft that cannot be entered yet (a line short, an account missing) shows the lines it has
 * and says why it is not balanced, never an error in place of the column.
 */
export function JournalPreview({
  id,
  version,
  posted = false,
}: {
  readonly id: string;
  /** Changes after a save, so the preview reads again. */
  readonly version: number;
  /** An approved invoice: the entries it wrote ("Bút toán đã ghi"), not the ones it would write. */
  readonly posted?: boolean;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const booksOff = useFeatureOff('accounting');
  const preview = useLedgerPreview('salesInvoice', id, {
    active: !booksOff && !posted,
    version,
  });
  const written = useLedgerEntries('salesInvoice', id, {
    active: !booksOff && posted,
    version,
  });
  if (booksOff) return null;
  const data = posted ? written.data?.data : preview.data?.data;
  if (!data) return null;
  const rows = rowsOf(
    posted ? data.lines.filter((line) => !line.reversal) : data.lines,
  );
  if (posted && !rows.length) return null;
  // A sales invoice that DEBITS a 511 account is a return or a discount booked straight against revenue: TT133 has no TK 521, its 511
  // takes "các khoản giảm trừ doanh thu" on the debit side (storage/legal-sources/tt133/tt133full.txt:4156-4159). Under TT99 the same
  // goes to 521 (tt99/congbao/59646-1-20251573-157499.txt:1263-1272), so the note never shows there.
  const contra = posted
    ? rows.find((row) => row.side === 'debit' && /^511/u.test(row.account))
        ?.account.split(' ')[0]
    : undefined;
  const issues = 'issues' in data ? data.issues : [];
  const balanced =
    Math.abs(data.totalDebit - data.totalCredit) < 0.5 && !issues.length;
  const money = (value: number): string =>
    formatAmount(String(value), i18n.language);
  return (
    <PropertyGroup title={t(
        posted
          ? 'sales.screens.invoice.journal.posted'
          : 'sales.screens.invoice.journal.title',
      )}>
      <div data-slot='journal-preview' className='grid gap-1 text-13'>
        {rows.map((row) => (
          <div key={row.key} className='flex items-baseline justify-between gap-3'>
            <span className='min-w-0 break-words'>
              {t(
                row.side === 'debit'
                  ? 'sales.screens.invoice.journal.debit'
                  : 'sales.screens.invoice.journal.credit',
              )}{' '}
              {row.account}
            </span>
            <span className='shrink-0 tabular-nums'>{money(row.amount)}</span>
          </div>
        ))}
        {contra ? (
          <p className='text-12 text-muted-foreground'>
            {t('sales.screens.invoice.journal.noContra', { account: contra })}
          </p>
        ) : null}
        {rows.length ? null : (
          <p className='text-12 text-muted-foreground'>
            {t('sales.screens.invoice.journal.none')}
          </p>
        )}
        {balanced ? null : (
          <p className='text-12 text-muted-foreground'>
            {issues.length
              ? issues
                  .map((issue) =>
                    t(`docs.errors.${issue.reason}`, {
                      defaultValue: issue.message,
                    }),
                  )
                  .join(' ')
              : t('sales.screens.invoice.journal.unbalanced', {
                  debit: money(data.totalDebit),
                  credit: money(data.totalCredit),
                })}
          </p>
        )}
      </div>
    </PropertyGroup>
  );
}
