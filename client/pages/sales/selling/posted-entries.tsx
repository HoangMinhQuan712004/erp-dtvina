import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { useLedgerEntries, useLedgerPreview } from '#components/accounting-document/ledger';
import { PropertyGroup } from '#components/record-frame/groups';
import { formatAmount } from '../../catalogs/form-model.js';

/**
 * "Bút toán đã ghi" of a confirmed delivery note in the property column (mock phieu-giao-da-dong-kt): one row per entry line,
 * "Nợ 632 Giá vốn hàng bán" and "Có 156 Hàng hoá" with the amount, and the line saying whose price it is. Nothing is drawn
 * while the note posted no entries (Kế toán off, a periodic inventory, the wait for the background posting).
 */
export function PostedEntries({
  type,
  id,
  version,
  draft = false,
}: {
  readonly type: string;
  readonly id: string;
  readonly version: number;
  /** A draft: the entries it would post, read as the server builds them (nothing is written). */
  readonly draft?: boolean;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const entries = useLedgerEntries(type, id, { active: !draft, version });
  const preview = useLedgerPreview(type, id, { active: draft, version });
  const read = draft ? preview.data?.data.lines : entries.data?.data.lines;
  // One row per account and side: a note of three goods posts three pairs, and the mock shows the sums.
  const sums = new Map<string, { debit: boolean; number: string; name: string; amount: number }>();
  for (const line of read ?? []) {
    if (line.reversal) continue;
    const debit = line.debit > 0;
    const key = `${debit ? 'd' : 'c'}:${line.account}`;
    const held = sums.get(key);
    const amount = debit ? line.debit : line.credit;
    if (!(amount > 0)) continue;
    if (held) held.amount += amount;
    else sums.set(key, { debit, number: line.accountNumber ?? '', name: line.accountName ?? '', amount });
  }
  const lines = [...sums.entries()].sort((a, b) => Number(b[1].debit) - Number(a[1].debit));
  if (!lines.length) return null;
  return (
    <PropertyGroup title={t(draft ? 'sales.screens.delivery.posted.draftTitle' : 'sales.screens.delivery.posted.title')}>
      {lines.map(([key, line]) => (
        <div key={key} className='flex items-baseline justify-between gap-3 py-1 text-13'>
          <span className='min-w-0 text-muted-foreground'>
            {`${t(line.debit ? 'sales.screens.delivery.posted.debit' : 'sales.screens.delivery.posted.credit')} ${line.number} ${line.name}`.replace(/\s+/gu, ' ')}
          </span>
          <span className='shrink-0 tabular-nums'>{formatAmount(String(Math.round(line.amount * 100) / 100), i18n.language)}</span>
        </div>
      ))}
      <p className='text-xs text-muted-foreground'>
        {t(draft ? 'sales.screens.delivery.posted.draftHint' : 'sales.screens.delivery.posted.hint')}
      </p>
    </PropertyGroup>
  );
}
