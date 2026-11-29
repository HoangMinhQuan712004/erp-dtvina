import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, ListPlus, ReceiptText } from 'lucide-react';
import { useRef, useState, type ReactElement } from 'react';

import { DangerDialog, TileLead } from '#components/overlay';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';

import { isBlankLine, type LineDraft } from '../../catalogs/form-model.js';
import { catalogModule } from '../../catalogs/modules.js';
import {
  afterFill,
  balanceSheetLines,
  writeOffLines,
  type BalanceSheetAccount,
  type OutstandingInvoice,
  type WriteOffBasis,
} from './fill-lines.js';
import { amountOf } from './lines-spec.js';

type Kind = 'balanceSheet' | 'writeOff';

interface Fetched {
  readonly kind: Kind;
  readonly lines: LineDraft[];
  readonly count: number;
}

const BASES: readonly string[] = ['receivable', 'payable'];

export interface JournalFillProps {
  readonly voucherType: string;
  readonly writeOffBasedOn: string;
  readonly writeOffAmount: string;
  readonly rows: readonly LineDraft[];
  readonly onRows: (rows: readonly LineDraft[]) => void;
}

/**
 * The two buttons that fill the table of a journal entry (docs/design/accounting-ui.md 7.1, `journal_entry.js`): "Lấy tài khoản
 * bảng cân đối" on an opening entry and "Lấy hoá đơn còn nợ" on a write-off entry. A table that already has lines asks first
 * whether to add to them or replace them; the toast that follows has "Hoàn tác" that puts the old lines back.
 *
 * A hook so the form can put the button at the end of the section's title (a secondary button, beside "Nhập nhanh") and the
 * message and the question under it: `button` and `notes` are `null` for a kind of entry that has no such button.
 */
// eslint-disable-next-line react-refresh/only-export-components -- the hook and the bar share the button and notes; a hook is not a component, so a reload of this file remounts the form once, which is fine.
export function useJournalFill({
  voucherType,
  writeOffBasedOn,
  writeOffAmount,
  rows,
  onRows,
}: JournalFillProps): {
  readonly button: ReactElement | null;
  readonly notes: ReactElement | null;
} {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{
    readonly tone: 'error' | 'info';
    readonly text: string;
  }>();
  const [asking, setAsking] = useState<Fetched>();
  // The latest rows for the undo, which runs long after this render.
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const kind: Kind | undefined =
    voucherType === 'openingEntry'
      ? 'balanceSheet'
      : voucherType === 'writeOffEntry'
        ? 'writeOff'
        : undefined;
  const tone = catalogModule('accounting').tone;

  async function fetchLines(): Promise<Fetched | undefined> {
    if (kind === 'balanceSheet') {
      const { data } = await api.request<{
        data: { accounts: BalanceSheetAccount[] };
      }>({ path: 'accounting/journalEntries/balanceSheetAccounts' });
      const lines = balanceSheetLines(data.accounts);
      return { kind: 'balanceSheet', lines, count: data.accounts.length };
    }
    const basis = writeOffBasedOn as WriteOffBasis;
    const amount = amountOf(writeOffAmount);
    const { data } = await api.request<{
      data: { items: OutstandingInvoice[]; truncated: boolean };
    }>({
      path: 'accounting/journalEntries/outstandingInvoices',
      query: {
        basedOn: basis,
        ...(amount > 0 ? { writeOffAmount: String(amount) } : {}),
      },
    });
    if (data.truncated)
      setMessage({
        tone: 'info',
        text: t('accountingDocument.journal.fill.truncated', {
          count: data.items.length,
        }),
      });
    return {
      kind: 'writeOff',
      lines: data.items.length ? writeOffLines(data.items, basis) : [],
      count: data.items.length,
    };
  }

  async function start(): Promise<void> {
    if (busy) return;
    setMessage(undefined);
    if (kind === 'writeOff' && !BASES.includes(writeOffBasedOn)) {
      setMessage({
        tone: 'error',
        text: t('accountingDocument.journal.fill.needBasis'),
      });
      return;
    }
    setBusy(true);
    let fetched: Fetched | undefined;
    try {
      fetched = await fetchLines();
    } catch {
      setMessage({
        tone: 'error',
        text: t('accountingDocument.journal.fill.failed'),
      });
      return;
    } finally {
      setBusy(false);
    }
    if (!fetched) return;
    if (fetched.count === 0) {
      setMessage({
        tone: 'info',
        text:
          fetched.kind === 'balanceSheet'
            ? t('accountingDocument.journal.fill.noAccounts')
            : amountOf(writeOffAmount) > 0
              ? t('accountingDocument.journal.fill.noInvoicesUpTo', {
                  amount: new Intl.NumberFormat().format(
                    amountOf(writeOffAmount),
                  ),
                })
              : t('accountingDocument.journal.fill.noInvoices'),
      });
      return;
    }
    if (rowsRef.current.some((row) => !isBlankLine(row))) setAsking(fetched);
    else apply(fetched, 'replace');
  }

  function apply(fetched: Fetched, mode: 'replace' | 'append'): void {
    const before = rowsRef.current;
    const next = afterFill(before, fetched.lines, mode);
    onRows(next);
    setAsking(undefined);
    toaster.show({
      type: 'success',
      title: t(
        fetched.kind === 'balanceSheet'
          ? 'accountingDocument.journal.fill.doneAccounts'
          : 'accountingDocument.journal.fill.doneInvoices',
        { count: fetched.count },
      ),
      description: t(
        fetched.kind === 'balanceSheet'
          ? 'accountingDocument.journal.fill.nextAccounts'
          : 'accountingDocument.journal.fill.nextInvoices',
      ),
      action: {
        label: t('accountingDocument.journal.fill.undo'),
        onClick: () => onRows(before),
      },
    });
  }

  if (!kind) return { button: null, notes: null };
  const opening = kind === 'balanceSheet';
  const Icon = opening ? ListPlus : ReceiptText;
  const button = (
    <Button
      type='button'
      variant='secondary'
      size='sm'
      data-action={opening ? 'fill-balance-sheet' : 'fill-outstanding'}
      aria-busy={busy}
      disabled={busy}
      onClick={() => void start()}
      className='pointer-coarse:h-11'
    >
      {busy ? (
        <Spinner data-icon='inline-start' aria-hidden />
      ) : (
        <Icon data-icon='inline-start' aria-hidden />
      )}
      {t(
        opening
          ? 'accountingDocument.journal.fill.balanceSheet'
          : 'accountingDocument.journal.fill.outstanding',
      )}
    </Button>
  );
  const notes = (
    <>
      {message ? (
        <p
          role={message.tone === 'error' ? 'alert' : 'status'}
          data-slot='journal-fill-message'
          className={
            message.tone === 'error'
              ? 'flex items-start gap-1.5 text-[13px] leading-5 text-destructive'
              : 'text-[13px] leading-5 text-muted-foreground'
          }
        >
          {message.tone === 'error' ? (
            <CircleAlert aria-hidden className='mt-0.5 size-4 shrink-0' />
          ) : null}
          <span className='min-w-0'>{message.text}</span>
        </p>
      ) : null}
      {asking ? (
        <DangerDialog
          open
          tone='neutral'
          lead={<TileLead icon={Icon} tone={tone} />}
          onClose={() => setAsking(undefined)}
          eyebrow={t(
            opening
              ? 'accountingDocument.journal.fill.balanceSheet'
              : 'accountingDocument.journal.fill.outstanding',
          )}
          title={t('accountingDocument.journal.fill.askTitle')}
          consequences={[
            t('accountingDocument.journal.fill.askFound', {
              count: asking.count,
              held: rows.filter((row) => !isBlankLine(row)).length,
            }),
          ]}
          options={[
            {
              value: 'append',
              label: t('accountingDocument.journal.fill.append'),
              description: t('accountingDocument.journal.fill.appendHint'),
              action: t('accountingDocument.journal.fill.appendAction'),
            },
            {
              value: 'replace',
              label: t('accountingDocument.journal.fill.replace'),
              description: t('accountingDocument.journal.fill.replaceHint'),
              action: t('accountingDocument.journal.fill.replaceAction'),
              note: t('accountingDocument.journal.fill.replaceNote'),
            },
          ]}
          onConfirm={(value) =>
            apply(asking, value === 'replace' ? 'replace' : 'append')
          }
        />
      ) : null}
    </>
  );
  return { button, notes };
}

/** The button with its message and question in one block (what the old form drew above the lines). */
export function JournalFillBar(props: JournalFillProps): ReactElement | null {
  const { button, notes } = useJournalFill(props);
  if (!button) return null;
  return (
    <div data-slot='journal-fill' className='flex min-w-0 flex-col gap-2'>
      <div className='flex flex-wrap items-center gap-2'>{button}</div>
      {notes}
    </div>
  );
}
