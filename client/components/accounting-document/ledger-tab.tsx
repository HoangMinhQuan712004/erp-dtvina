import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Skeleton } from '#components/ui/skeleton';

import {
  issuesOfError,
  useLedgerEntries,
  useLedgerPreview,
  type LedgerLineView,
  type PostingIssue,
} from './ledger.js';

/** The account as accountants call it: the number first, then the name ("111 Tiền mặt"). */
function accountText(line: LedgerLineView): string {
  return line.accountNumber
    ? `${line.accountNumber} ${line.accountName ?? ''}`.trim()
    : (line.accountName ?? line.account);
}

function useMoney(): (value: number) => string {
  const { i18n } = useTranslation();
  const format = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 6,
  });
  return (value) => format.format(value);
}

/** A debit or a credit cell: an empty side is a dash, not a zero. */
function Amount({
  value,
  className,
}: {
  readonly value: number;
  readonly className?: string;
}): ReactElement {
  const money = useMoney();
  return (
    <span
      className={cn(
        'block text-right tabular-nums',
        value === 0 && 'text-muted-foreground',
        className,
      )}
    >
      {value === 0 ? '–' : money(value)}
    </span>
  );
}

function Lines({
  lines,
  totalDebit,
  totalCredit,
}: {
  readonly lines: readonly LedgerLineView[];
  readonly totalDebit: number;
  readonly totalCredit: number;
}): ReactElement {
  const { t } = useTranslation();
  const money = useMoney();
  const level = totalDebit === totalCredit;
  return (
    <div data-slot='ledger-lines' className='@container/ledger min-w-0'>
      {/* Wide: one table. Narrow: a card per line, the amounts under the account. */}
      <div className='hidden overflow-x-auto rounded-lg border @xl/ledger:block'>
        <table data-column-lines className='w-full min-w-[40rem] text-sm'>
          <thead className='bg-muted text-left text-muted-foreground'>
            <tr>
              <th className='px-3 py-2 font-normal whitespace-nowrap'>
                {t('accountingDocument.ledger.account')}
              </th>
              <th className='px-3 py-2 font-normal whitespace-nowrap'>
                {t('accountingDocument.ledger.party')}
              </th>
              <th className='px-3 py-2 font-normal whitespace-nowrap'>
                {t('accountingDocument.ledger.costCenter')}
              </th>
              <th className='px-3 py-2 text-right font-normal whitespace-nowrap'>
                {t('accountingDocument.ledger.debit')}
              </th>
              <th className='px-3 py-2 text-right font-normal whitespace-nowrap'>
                {t('accountingDocument.ledger.credit')}
              </th>
              <th className='px-3 py-2 font-normal whitespace-nowrap'>
                {t('accountingDocument.ledger.remark')}
              </th>
            </tr>
          </thead>
          <tbody className='divide-y'>
            {lines.map((line, index) => (
              <tr
                key={index}
                data-reversal={line.reversal ? '' : undefined}
                className={cn(line.reversal && 'text-muted-foreground')}
              >
                <td className='px-3 py-2 align-top'>{accountText(line)}</td>
                <td className='px-3 py-2 align-top'>{line.partyName ?? '–'}</td>
                <td className='px-3 py-2 align-top'>
                  {line.costCenterName ?? '–'}
                </td>
                <td className='px-3 py-2 align-top'>
                  <Amount value={line.debit} />
                </td>
                <td className='px-3 py-2 align-top'>
                  <Amount value={line.credit} />
                </td>
                <td className='px-3 py-2 align-top break-words'>
                  {line.remarks ?? '–'}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className='border-t bg-muted/40 font-medium'>
            <tr>
              <td colSpan={3} className='px-3 py-2'>
                {t('accountingDocument.ledger.total')}
              </td>
              <td className='px-3 py-2'>
                <Amount value={totalDebit} />
              </td>
              <td className='px-3 py-2'>
                <Amount value={totalCredit} />
              </td>
              <td className='px-3 py-2 text-muted-foreground'>
                {level ? t('accountingDocument.ledger.level') : null}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <ul className='flex flex-col gap-2 @xl/ledger:hidden'>
        {lines.map((line, index) => (
          <li
            key={index}
            data-reversal={line.reversal ? '' : undefined}
            className={cn(
              'flex flex-col gap-1 rounded-lg border p-3 text-sm',
              line.reversal && 'text-muted-foreground',
            )}
          >
            <span className='font-medium break-words'>{accountText(line)}</span>
            {line.partyName || line.costCenterName ? (
              <span className='break-words text-muted-foreground'>
                {[line.partyName, line.costCenterName]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            ) : null}
            <span className='grid grid-cols-2 gap-3'>
              <span>
                <span className='block text-[13px] text-muted-foreground'>
                  {t('accountingDocument.ledger.debit')}
                </span>
                <Amount value={line.debit} className='text-left' />
              </span>
              <span>
                <span className='block text-[13px] text-muted-foreground'>
                  {t('accountingDocument.ledger.credit')}
                </span>
                <Amount value={line.credit} className='text-left' />
              </span>
            </span>
            {line.remarks ? (
              <span className='break-words text-muted-foreground'>
                {line.remarks}
              </span>
            ) : null}
          </li>
        ))}
        <li className='flex flex-col gap-1 rounded-lg bg-muted/40 p-3 text-sm font-medium'>
          <span>{t('accountingDocument.ledger.total')}</span>
          <span className='grid grid-cols-2 gap-3 tabular-nums'>
            <span>{money(totalDebit)}</span>
            <span>{money(totalCredit)}</span>
          </span>
        </li>
      </ul>
    </div>
  );
}

/** The refusals of the posting path, said in the person's words with the line they are about. */
function Issues({
  issues,
}: {
  readonly issues: readonly PostingIssue[];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Alert variant='destructive' data-slot='ledger-issues'>
      <CircleAlert />
      <AlertTitle>{t('accountingDocument.ledger.issuesTitle')}</AlertTitle>
      <AlertDescription>
        <ul className='mt-1 flex flex-col gap-1'>
          {issues.map((issue, index) => (
            <li key={index} className='break-words'>
              {issue.line
                ? t('accountingDocument.ledger.issueLine', {
                    line: issue.line,
                  })
                : null}
              {t(`docs.errors.${issue.reason}`, {
                defaultValue: issue.message,
              })}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

function Loading(): ReactElement {
  return (
    <div aria-busy='true' className='flex flex-col gap-2'>
      <Skeleton className='h-9 w-full' />
      <Skeleton className='h-9 w-full' />
      <Skeleton className='h-9 w-full' />
    </div>
  );
}

function Failed({ retry }: { readonly retry: () => void }): ReactElement {
  const { t } = useTranslation();
  return (
    <Alert variant='destructive' role='alert'>
      <CircleAlert />
      <AlertTitle>{t('accountingDocument.ledger.failed')}</AlertTitle>
      <AlertDescription>
        <button
          type='button'
          onClick={retry}
          className='cursor-pointer underline underline-offset-4 pointer-coarse:min-h-11'
        >
          {t('recordPage.retry')}
        </button>
      </AlertDescription>
    </Alert>
  );
}

export interface LedgerTabProps {
  readonly type: string;
  readonly recordId: string;
  /** The document's status; a draft shows the preview, a posted or cancelled one its entries. */
  readonly status: string;
  /** Changes after a save or a step, so the tab reads again. */
  readonly version: number;
  /** The form has changes not saved: the preview is of the saved document. */
  readonly dirty?: boolean;
  /** A footer under the table, such as a link to the general ledger. */
  readonly footer?: ReactNode;
}

/**
 * The "Bút toán" tab of an accounting document (docs/design/accounting-ui.md, section 4): what the draft would post
 * (the server builds the entries without writing; unbalanced or incomplete entries show their reasons in place of the
 * table), or the entries the document posted, a cancelled one with its reversal dimmed, or the wait for the background
 * posting of a large document.
 */
export function LedgerTab({
  type,
  recordId,
  status,
  version,
  dirty = false,
  footer,
}: LedgerTabProps): ReactElement {
  const { t } = useTranslation();
  const draft = status === 'draft' || status === 'returned';
  const preview = useLedgerPreview(type, recordId, {
    active: draft,
    version,
  });
  const entries = useLedgerEntries(type, recordId, {
    active: !draft,
    version,
  });

  if (draft) {
    const data = preview.data?.data;
    return (
      <div className='flex min-w-0 flex-col gap-3' data-slot='ledger-preview'>
        <p className='text-sm text-muted-foreground'>
          {t('accountingDocument.ledger.previewHint')}
        </p>
        {dirty ? (
          <p className='text-sm text-muted-foreground'>
            {t('accountingDocument.ledger.previewDirty')}
          </p>
        ) : null}
        {preview.error ? (
          (() => {
            const refused = issuesOfError(preview.error);
            return refused ? (
              <Issues issues={refused} />
            ) : (
              <Failed retry={preview.reload} />
            );
          })()
        ) : !data ? (
          <Loading />
        ) : (
          <>
            {data.issues.length ? <Issues issues={data.issues} /> : null}
            {data.lines.length ? (
              <Lines
                lines={data.lines}
                totalDebit={data.totalDebit}
                totalCredit={data.totalCredit}
              />
            ) : data.issues.length ? null : (
              <p className='text-sm text-muted-foreground'>
                {t('accountingDocument.ledger.previewEmpty')}
              </p>
            )}
          </>
        )}
      </div>
    );
  }

  const data = entries.data?.data;
  return (
    <div className='flex min-w-0 flex-col gap-3' data-slot='ledger-entries'>
      {entries.error ? (
        <Failed retry={entries.reload} />
      ) : !data ? (
        <Loading />
      ) : (
        <>
          {data.postingStatus === 'pending' ? (
            <Alert data-slot='ledger-pending'>
              <LoaderCircle className='animate-spin' />
              <AlertTitle>{t('accountingDocument.ledger.pending')}</AlertTitle>
              <AlertDescription>
                {t('accountingDocument.ledger.pendingText')}
              </AlertDescription>
            </Alert>
          ) : null}
          {data.lines.length ? (
            <Lines
              lines={data.lines}
              totalDebit={data.totalDebit}
              totalCredit={data.totalCredit}
            />
          ) : data.postingStatus === 'pending' ? null : (
            <p className='text-sm text-muted-foreground'>
              {t('accountingDocument.ledger.none')}
            </p>
          )}
          {data.postingStatus === 'reversed' ? (
            <p className='text-sm text-muted-foreground'>
              {t('accountingDocument.ledger.reversedHint')}
            </p>
          ) : null}
          {footer}
        </>
      )}
    </div>
  );
}
