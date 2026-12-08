import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import type { ColumnDef } from '@tanstack/react-table';
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react';
import { cn } from 'cn';

import { DataTable, type DataTableLine } from '#components/data-table';
import { BudgetExcessLine, excessOf } from './budget-notice.js';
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

/** The width of the box in px, kept up to date; 0 before it is measured (a test without layout). */
function useBoxWidth(ref: RefObject<HTMLElement | null>): number {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    setWidth(node.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setWidth(node.clientWidth));
    observer.observe(node);
    return () => observer.disconnect();
  }, [ref]);
  return width;
}

/** The table is drawn from this width of its own (px); narrower, each line is a card. */
const TABLE_FROM = 576;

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
  const boxRef = useRef<HTMLDivElement>(null);
  const width = useBoxWidth(boxRef);
  // Before it is measured (and where nothing is laid out, as in a test) the table is drawn.
  const wide = width === 0 || width >= TABLE_FROM;
  const columns = useMemo<ColumnDef<LedgerLineView>[]>(() => {
    const head = (key: string) => t(`accountingDocument.ledger.${key}`);
    const dim = (line: LedgerLineView) =>
      line.reversal && 'text-muted-foreground';
    const side = (key: 'debit' | 'credit'): ColumnDef<LedgerLineView> => ({
      id: key,
      accessorFn: (line) => line[key],
      header: head(key),
      meta: { label: head(key), align: 'end', fitWidth: 130, minWidth: 100 },
      cell: ({ row }) => (
        <Amount value={row.original[key]} className={cn(dim(row.original))} />
      ),
    });
    return [
      {
        id: 'account',
        accessorFn: (line) => accountText(line),
        header: head('account'),
        meta: {
          label: head('account'),
          wrap: true,
          fitWidth: 220,
          minWidth: 150,
        },
        cell: ({ row }) => (
          <span
            className={cn(
              'min-w-0 break-words whitespace-normal',
              dim(row.original),
            )}
          >
            {accountText(row.original)}
          </span>
        ),
      },
      {
        id: 'party',
        accessorFn: (line) => line.partyName ?? '',
        header: head('party'),
        meta: {
          label: head('party'),
          plain: true,
          wrap: true,
          autoHide: 2,
          fitWidth: 180,
          // A short name ("[smoke] Khách hàng", 18 characters) stays on one line: 160px holds about 20 characters (rule 22).
          minWidth: 160,
        },
        cell: ({ row }) => (
          <span
            className={cn(
              'min-w-0 break-words whitespace-normal',
              dim(row.original),
            )}
          >
            {row.original.partyName ?? '–'}
          </span>
        ),
      },
      {
        id: 'costCenter',
        accessorFn: (line) => line.costCenterName ?? '',
        header: head('costCenter'),
        meta: {
          label: head('costCenter'),
          plain: true,
          wrap: true,
          autoHide: 3,
          fitWidth: 150,
          minWidth: 110,
        },
        cell: ({ row }) => (
          <span
            className={cn(
              'min-w-0 break-words whitespace-normal',
              dim(row.original),
            )}
          >
            {row.original.costCenterName ?? '–'}
          </span>
        ),
      },
      side('debit'),
      side('credit'),
      {
        id: 'remark',
        accessorFn: (line) => line.remarks ?? '',
        header: head('remark'),
        meta: {
          label: head('remark'),
          plain: true,
          wrap: true,
          autoHide: 1,
          fitWidth: 200,
          minWidth: 120,
        },
        cell: ({ row }) => (
          <span
            className={cn(
              'min-w-0 break-words whitespace-normal',
              dim(row.original),
            )}
          >
            {row.original.remarks ?? '–'}
          </span>
        ),
      },
    ];
  }, [t]);
  const bottom = useMemo<DataTableLine[]>(
    () => [
      {
        key: 'total',
        tone: 'grand',
        label: t('accountingDocument.ledger.total'),
        cells: {
          debit: <Amount value={totalDebit} />,
          credit: <Amount value={totalCredit} />,
          ...(level
            ? {
                remark: (
                  <span className='font-normal text-muted-foreground'>
                    {t('accountingDocument.ledger.level')}
                  </span>
                ),
              }
            : {}),
        },
        data: { line: 'total' },
      },
    ],
    [t, totalDebit, totalCredit, level],
  );
  const rowData = useCallback(
    (line: LedgerLineView) => ({ reversal: line.reversal ? '' : undefined }),
    [],
  );
  return (
    <div ref={boxRef} data-slot='ledger-lines' className='min-w-0'>
      {/* Wide: the shared table (sort, widths and the gear are the person's). Narrow: a card per line, the amounts under the account. */}
      {wide ? (
        <DataTable
          tableId='accounting.document.ledger'
          columns={columns}
          data={lines}
          pagination={false}
          getRowId={(_line, index) => String(index)}
          getColumnLabel={(column) => column.columnDef.meta?.label ?? column.id}
          actionsColumnId={null}
          bottomLines={bottom}
          rowData={rowData}
        />
      ) : null}
      {wide ? null : (
        <ul className='flex flex-col gap-2'>
          {lines.map((line, index) => (
            <li
              key={index}
              data-reversal={line.reversal ? '' : undefined}
              className={cn(
                'flex flex-col gap-1 rounded-lg border p-3 text-sm',
                line.reversal && 'text-muted-foreground',
              )}
            >
              <span className='font-medium break-words'>
                {accountText(line)}
              </span>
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
      )}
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
              {issue.reason === 'ACCOUNTING_BUDGET_EXCEEDED' &&
              excessOf(issue.metadata) ? (
                <BudgetExcessLine data={excessOf(issue.metadata)!} />
              ) : (
                t(`docs.errors.${issue.reason}`, {
                  defaultValue: issue.message,
                })
              )}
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
  /** What the document is called in the preview line: `invoice`, `journal`, `payment`, `closing`; else "document". */
  readonly kind?: 'invoice' | 'journal' | 'payment' | 'closing';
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
  kind,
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
        {/* One short line, in the name of the document that is open; while editing, the way to refresh is said after it. */}
        <p className='text-sm text-muted-foreground'>
          {t('accountingDocument.ledger.previewHint', {
            kind: t(`accountingDocument.ledger.kinds.${kind ?? 'other'}`),
          })}
          {dirty ? ` ${t('accountingDocument.ledger.previewDirty')}` : ''}
        </p>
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
