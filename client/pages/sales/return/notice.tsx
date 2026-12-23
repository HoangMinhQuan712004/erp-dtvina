import { useTranslation } from '@nocobase/i18n/client';
import { Undo2 } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import { recordPath as documentPath } from '#components/record-page/model';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { useMoney } from '../../purchasing/shared-hooks.js';
import { textOf } from '../../catalogs/form-model.js';
import { recordPath, type ReturnRow, type ReturnType } from './model.js';

const LINK =
  'font-medium text-primary underline-offset-4 hover:underline pointer-coarse:-my-3.5 pointer-coarse:inline-block pointer-coarse:py-3.5';

function Box({
  children,
}: {
  readonly children: ReactElement | readonly ReactElement[];
}): ReactElement {
  return (
    <div
      data-slot='return-notice'
      className='mb-3 flex items-start gap-2 rounded-lg border bg-card px-3 py-2.5 text-13'
    >
      <Undo2 aria-hidden className='mt-0.5 size-4 shrink-0 text-primary' />
      <p className='min-w-0'>{children}</p>
    </div>
  );
}

/** The number of the source document, read from the document itself. */
function useNumber(type: ReturnType, id: string): string {
  const read = useListData<{ data: { number?: unknown } }>(
    documentPath(type, id),
  );
  return textOf(read.data?.data.number);
}

/** The sales order the returned goods were sold on, when the return itself is linked to no order. */
export function OrderSourceLink({ id }: { readonly id: string }): ReactElement {
  const read = useListData<{ data: { number?: unknown } }>(
    documentPath('salesOrder', id),
  );
  return (
    <Link to={`/sales/orders/${encodeURIComponent(id)}`} className={LINK}>
      {textOf(read.data?.data.number)}
    </Link>
  );
}

/** The source document of a return as a link: its number is read from the document itself. */
export function ReturnSourceLink({
  type,
  id,
}: {
  readonly type: ReturnType;
  readonly id: string;
}): ReactElement {
  const number = useNumber(type, id);
  return (
    <Link to={recordPath(type, id)} className={LINK}>
      {number}
    </Link>
  );
}

interface Named {
  readonly id: string;
  readonly number: string | null;
}

interface Summary {
  readonly source?: Named | null;
  readonly returns?: readonly (Named & {
    readonly date: string | null;
    readonly reason: string | null;
    readonly warehouse: string;
    readonly lines: readonly {
      itemName: string | null;
      qty: number;
      uomName: string | null;
    }[];
  })[];
  readonly billedBy?: readonly Named[];
  readonly returnInvoices?: readonly (Named & {
    offsetOriginal: boolean;
    total?: number;
  })[];
  readonly original?: (Named & { outstanding?: number }) | null;
  readonly notes?: readonly Named[];
  readonly discount?: boolean;
  readonly lines?: readonly {
    itemName: string | null;
    qty: number;
    uomName: string | null;
    amount?: number;
  }[];
  readonly otherDebt?: (Named & { outstanding: number; left: number }) | null;
}

function useSummary(type: ReturnType, id: string): Summary {
  const read = useListData<{ data: Summary }>(
    `sales/returns/summary?type=${type}&id=${encodeURIComponent(id)}`,
    { keepPreviousData: true },
  );
  return read.data?.data ?? {};
}

const MARK = String.fromCharCode(1);

/** A sentence from a locale key whose {{link}} / {{link2}} stand for links: the text between them stays text. */
function sentence(text: string, links: readonly ReactNode[]): ReactNode {
  return text
    .split(new RegExp(`${MARK}(\\d)${MARK}`))
    .map((part, index) =>
      index % 2 ? (
        <span key={`link-${part}`}>{links[Number(part)]}</span>
      ) : (
        part
      ),
    );
}

function NumberLink({
  type,
  row,
}: {
  readonly type: ReturnType;
  readonly row: Named;
}): ReactElement {
  return (
    <Link to={recordPath(type, row.id)} className={LINK}>
      {row.number ?? ''}
    </Link>
  );
}

function itemsText(
  lines: readonly {
    itemName: string | null;
    qty: number;
    uomName: string | null;
  }[],
): string {
  return lines
    .map((one) =>
      `${one.qty} ${one.uomName ?? ''} ${one.itemName ?? ''}`
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .join(', ');
}

/**
 * The banner over the lines of a return (mocks `phieu-giao-phieu-tra`, `hoa-don-hoa-don-tra`): one concrete sentence per fact, the
 * documents named as links. A note says what it returns and whether a return invoice follows; an invoice says what it returns,
 * how the credit is settled and what the customer still owes.
 */
export function ReturnOfNotice({
  type,
  id,
  record,
}: {
  readonly type: ReturnType;
  readonly id: string;
  readonly record: Readonly<Record<string, unknown>>;
}): ReactElement {
  const { t } = useTranslation();
  const money = useMoney(textOf(record.currency), 'VND');
  const summary = useSummary(type, id);
  const link = (n: number): string => `${MARK}${n}${MARK}`;
  const parts: ReactNode[] = [];
  if (type === 'deliveryNote') {
    const invoice = summary.returnInvoices?.[0];
    const billed = summary.billedBy?.[0];
    parts.push(
      sentence(
        t('sales.returns.notice.noteOf', {
          link: link(0),
          reason: textOf(record.returnReason) || '-',
        }),
        [
          summary.source ? (
            <NumberLink key='s' type='deliveryNote' row={summary.source} />
          ) : (
            ''
          ),
        ],
      ),
    );
    if (billed && invoice)
      parts.push(
        sentence(
          t('sales.returns.notice.noteBilled', {
            link: link(0),
            link2: link(1),
          }),
          [
            <NumberLink key='b' type='salesInvoice' row={billed} />,
            <NumberLink key='r' type='salesInvoice' row={invoice} />,
          ],
        ),
      );
    else if (summary.source && !billed)
      parts.push(t('sales.returns.notice.noteNotBilled'));
  } else {
    const original = summary.original;
    const note = summary.notes?.[0];
    parts.push(
      summary.discount
        ? sentence(
            t('sales.returns.notice.invoiceDiscount', {
              link: link(0),
              amount: money(
                summary.lines?.reduce(
                  (sum, one) => sum + (one.amount ?? 0),
                  0,
                ) ?? 0,
              ),
            }),
            [
              original ? (
                <NumberLink key='o' type='salesInvoice' row={original} />
              ) : (
                ''
              ),
            ],
          )
        : sentence(
            t(
              note
                ? 'sales.returns.notice.invoiceOf'
                : 'sales.returns.notice.invoiceOfNoNote',
              {
                link: link(0),
                items: itemsText(summary.lines ?? []),
                link2: link(1),
              },
            ),
            [
              original ? (
                <NumberLink key='o' type='salesInvoice' row={original} />
              ) : (
                ''
              ),
              note ? <NumberLink key='n' type='deliveryNote' row={note} /> : '',
            ],
          ),
    );
    parts.push(
      t(
        record.updateOutstandingForSelf === false
          ? 'sales.returns.notice.offsetOriginal'
          : 'sales.returns.notice.keptOnReturn',
      ),
    );
    if (summary.otherDebt)
      parts.push(
        sentence(
          t('sales.returns.notice.debt', {
            customer:
              textOf(record.customerName) || t('sales.returns.notice.customer'),
            link: link(0),
            amount: money(summary.otherDebt.outstanding),
            left: money(summary.otherDebt.left),
          }),
          [<NumberLink key='d' type='salesInvoice' row={summary.otherDebt} />],
        ),
      );
  }
  return (
    <Box>
      <>
        {parts.map((part, index) => (
          // The sentences of one banner are built in a fixed order and never reorder.
          // eslint-disable-next-line @eslint-react/no-array-index-key
          <span key={index}>
            {index ? ' ' : ''}
            {part}
          </span>
        ))}
      </>
    </Box>
  );
}

/** The banner over the lines of a document that was returned: each return, its goods, warehouse and reason, and its return invoice. */
export function ReturnedNotice({
  type,
  id,
  percent,
}: {
  readonly type: ReturnType;
  readonly id: string;
  readonly percent: number;
}): ReactElement | null {
  const { t } = useTranslation();
  const money = useMoney('', 'VND');
  const summary = useSummary(type, id);
  const link = (n: number): string => `${MARK}${n}${MARK}`;
  const list = useListData<{ data: { rows: readonly ReturnRow[] } }>(
    `sales/returns?of=${encodeURIComponent(id)}&pageSize=20`,
    { keepPreviousData: true, active: type === 'salesInvoice' },
  );
  if (!(percent > 0)) return null;
  if (type === 'salesInvoice')
    return (
      <Box>
        <>
          {t('sales.returns.notice.invoiceReturned')}{' '}
          {(list.data?.data.rows ?? []).map((row, index) => (
            <span key={`${row.type}:${row.id}`}>
              {index ? ', ' : ''}
              <Link to={recordPath(row.type, row.id)} className={LINK}>
                {row.number ?? t('sales.returns.draftNumber')}
              </Link>
            </span>
          ))}
        </>
      </Box>
    );
  const invoice = summary.returnInvoices?.[0];
  return (
    <Box>
      <>
        {(summary.returns ?? []).map((one, index) => (
          <span key={one.id}>
            {index ? ' ' : ''}
            {sentence(
              t('sales.returns.notice.returned', {
                items: itemsText(one.lines),
                link: link(0),
                date: dayText(one.date ?? ''),
                reason: one.reason || '-',
              }),
              [<NumberLink key='n' type='deliveryNote' row={one} />],
            )}{' '}
            {one.warehouse
              ? t('sales.returns.notice.backTo', { warehouse: one.warehouse })
              : null}
            {invoice && index === (summary.returns?.length ?? 1) - 1 ? (
              <>
                {' '}
                {sentence(
                  t(
                    invoice.offsetOriginal
                      ? 'sales.returns.notice.invoiceOffset'
                      : 'sales.returns.notice.invoiceKept',
                    { link: link(0), amount: money(invoice.total ?? 0) },
                  ),
                  [<NumberLink key='i' type='salesInvoice' row={invoice} />],
                )}
              </>
            ) : null}
          </span>
        ))}
      </>
    </Box>
  );
}
