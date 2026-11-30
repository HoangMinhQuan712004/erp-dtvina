import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ReceiptText } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';

import type { LineDraft } from '../../catalogs/form-model.js';
import {
  writeOffLines,
  type OutstandingInvoice,
  type WriteOffBasis,
} from './fill-lines.js';
import { amountOf } from './lines-spec.js';

const BASES: readonly string[] = ['receivable', 'payable'];

export interface JournalFillProps {
  readonly voucherType: string;
  readonly writeOffBasedOn: string;
  readonly writeOffAmount: string;
  readonly onRows: (rows: readonly LineDraft[]) => void;
}

/**
 * "Lấy hoá đơn còn nợ" of a write-off entry (`get_outstanding_invoices`, journal_entry.py:959-980): the table is replaced at
 * once by a row per outstanding invoice and a balancing row. ERPNext asks nothing first, offers no undo and says nothing when
 * no basis is chosen or no invoice is found, so neither does this. `button` is `null` for any other kind of entry.
 */
export function useJournalFill({
  voucherType,
  writeOffBasedOn,
  writeOffAmount,
  onRows,
}: JournalFillProps): { readonly button: ReactElement | null } {
  const { t } = useTranslation();
  const api = useApiClient();
  const [busy, setBusy] = useState(false);

  async function start(): Promise<void> {
    if (busy || !BASES.includes(writeOffBasedOn)) return;
    const basis = writeOffBasedOn as WriteOffBasis;
    const amount = amountOf(writeOffAmount);
    setBusy(true);
    try {
      const { data } = await api.request<{
        data: { items: OutstandingInvoice[]; truncated: boolean };
      }>({
        path: 'accounting/journalEntries/outstandingInvoices',
        query: {
          basedOn: basis,
          ...(amount > 0 ? { writeOffAmount: String(amount) } : {}),
        },
      });
      onRows(data.items.length ? writeOffLines(data.items, basis) : []);
    } catch {
      // The table is left as it was.
    } finally {
      setBusy(false);
    }
  }

  if (voucherType !== 'writeOffEntry') return { button: null };
  const button = (
    <Button
      type='button'
      variant='secondary'
      size='sm'
      data-action='fill-outstanding'
      aria-busy={busy}
      disabled={busy}
      onClick={() => void start()}
      className='pointer-coarse:h-11'
    >
      {busy ? (
        <Spinner data-icon='inline-start' aria-hidden />
      ) : (
        <ReceiptText data-icon='inline-start' aria-hidden />
      )}
      {t('accountingDocument.journal.fill.outstanding')}
    </Button>
  );
  return { button };
}
