/**
 * The stock side of a work order in a project of short forms (`noi-1`, `noi-5`): the number "Còn dùng được" opening what it
 * is made of, and buying what is short as one draft request that names the order (`server/manufacturing/work-order-buy.ts`).
 */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { announceDataChange } from '#hooks/use-data-changes';
import { useOneRun } from '#hooks/use-one-run';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
} from '#hooks/use-submissions';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';

const REQUEST = 'materialRequest';
const REQUEST_PATH = '/purchasing/material-requests';

/** Whether this person may ask for materials to be bought. */
// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export function useMayBuy(): boolean {
  const off = useFeatureOff('materialRequests');
  return useDocumentCan(REQUEST, 'create').can && !off;
}

/** Makes the draft request of an order and opens it. */
// eslint-disable-next-line react-refresh/only-export-components -- shared by the screens of this one feature
export function useBuyForOrder(): (
  orderId: string,
  items?: readonly string[],
) => Promise<void> {
  const { t } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  const toaster = useToaster();
  const navigate = useNavigate();
  const once = useOneRun();
  // One press makes one request: locked until the made one is on screen (bug #143).
  const buy = async (orderId: string, items?: readonly string[]) => {
    const path = `manufacturing/workOrders/${encodeURIComponent(orderId)}/materialRequest`;
    const json = items ? { items: [...items] } : {};
    try {
      const made = await submission.run({ path, body: json }, (key, signal) =>
        api
          .request<{
            data: { made: { id: string; number: string } | null };
          }>({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(({ data }) => data),
      );
      if (!made) return;
      if (!made.made) {
        toaster.show({
          type: 'success',
          title: t('manufacturingShort.buy.nothing'),
        });
        return;
      }
      announceDataChange({ scopes: [`documents/${REQUEST}`] });
      toaster.show({
        type: 'success',
        title: t('manufacturingShort.buy.made', { number: made.made.number }),
      });
      await navigate(`${REQUEST_PATH}/${encodeURIComponent(made.made.id)}`);
    } catch (error) {
      settleSubmission(submission, error);
      const found = error as {
        reason?: string;
        payload?: { error?: { metadata?: Record<string, unknown> } };
      } | null;
      toaster.show({
        type: 'error',
        title: isPendingSubmission(error)
          ? t(PENDING_SUBMISSION_MESSAGE)
          : t(`docs.errors.${found?.reason ?? ''}`, {
              ...found?.payload?.error?.metadata,
              defaultValue: t('manufacturingShort.buy.failed'),
            }),
      });
    }
  };
  return (orderId, items) => once.run(() => buy(orderId, items));
}

export interface DraftAsk {
  readonly qty: number;
  readonly id?: string;
  readonly number?: string;
  readonly maker?: string;
}

interface Part {
  readonly kind: string;
  readonly qty: number;
  readonly date: string | null;
  readonly late: boolean;
  readonly document: {
    readonly type: string;
    readonly id: string | null;
    readonly number: string | null;
    readonly partner: string | null;
    readonly subject: string | null;
  } | null;
}
interface Held {
  readonly figures: { readonly usable: number };
  readonly parts: readonly Part[];
}

const PATHS: Readonly<Record<string, string>> = {
  salesOrder: '/sales/orders',
  workOrder: '/manufacturing/work-orders',
  purchaseOrder: '/purchasing/purchase-orders',
  purchaseInvoice: '/purchasing/purchase-invoices',
  stockEntry: '/stock/entries',
  materialRequest: REQUEST_PATH,
};

const MINUS = new Set(['promised', 'reserved']);

export interface UsableQuery {
  readonly item: string;
  readonly warehouse: string;
  readonly needBy: string;
  readonly orderId: string;
}

function Breakdown({
  query,
  need,
  figure,
}: {
  readonly query: UsableQuery;
  readonly need: number;
  readonly figure: (value: number) => string;
}): ReactElement {
  const { t } = useTranslation();
  const text = (key: string): string => t(`manufacturingShort.buy.${key}`);
  const search = new URLSearchParams({
    items: query.item,
    ...(query.warehouse ? { warehouse: query.warehouse } : {}),
    ...(query.needBy ? { needBy: query.needBy } : {}),
    ...(query.orderId ? { excludeWorkOrder: query.orderId } : {}),
  });
  const held = useListData<{ data: Record<string, Held> }>(
    `stock/usable?${search}`,
  ).data?.data[query.item];
  if (!held) return <p className='py-2 text-13 text-muted-foreground'>…</p>;
  const usable = held.figures.usable;
  const short = Math.max(need - Math.max(usable, 0), 0);
  const line = (
    key: string,
    label: ReactNode,
    value: string,
    day?: string | null,
    strong?: string,
  ): ReactElement => (
    <div
      key={key}
      className={`flex min-h-9 items-center gap-3 border-t py-1 text-13 ${strong ?? ''}`}
    >
      <span className='min-w-0 flex-1'>{label}</span>
      {day ? (
        <span className='text-muted-foreground'>
          {dayText(day.slice(0, 10)).slice(0, 5)}
        </span>
      ) : null}
      <span className='w-20 text-right font-semibold tabular-nums'>
        {value}
      </span>
    </div>
  );
  return (
    <div data-slot='usable-parts'>
      {/* The store's own count is always said, a zero too (mock noi-5). */}
      {held.parts.some((part) => part.kind === 'onHand')
        ? null
        : line('onHand', text('kinds.onHand'), figure(0))}
      {held.parts.map((part, index) => {
        const doc = part.document;
        const path = doc?.id ? PATHS[doc.type] : undefined;
        const label = doc ? (
          <>
            {path ? (
              <Link
                className='font-medium whitespace-nowrap text-primary'
                to={`${path}/${encodeURIComponent(doc.id!)}`}
              >
                {doc.number}
              </Link>
            ) : (
              <span className='font-medium'>
                {doc.number ?? text(`kinds.${part.kind}`)}
              </span>
            )}{' '}
            <span>
              {doc.number ? text(`kinds.${part.kind}`) : ''}
              {part.late ? ` (${text('late')})` : ''}
            </span>
          </>
        ) : (
          text(`kinds.${part.kind}`)
        );
        return line(
          String(index),
          label,
          `${MINUS.has(part.kind) ? '−' : ''}${figure(part.qty)}`,
          part.date,
        );
      })}
      {line('usable', text('usable'), figure(usable), null, 'font-semibold')}
      {line('need', text('need'), figure(need), query.needBy || null)}
      {short > 0
        ? line(
            'short',
            text('short'),
            figure(short),
            null,
            'font-semibold text-destructive',
          )
        : null}
    </div>
  );
}

/** The number of a line, which opens what it is made of. */
export function UsableNumber({
  label,
  title,
  query,
  need,
  figure,
  plain = false,
}: {
  /** A figure that does not read as a link (a phone card): dotted under, in the text's colour. */
  readonly plain?: boolean;
  readonly label: ReactNode;
  readonly title: string;
  readonly query: UsableQuery;
  readonly need: number;
  readonly figure: (value: number) => string;
}): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        data-mfg-plain={plain || undefined}
        className={
          plain
            ? 'inline p-0 align-baseline font-semibold underline decoration-dotted underline-offset-4 pointer-coarse:-my-3 pointer-coarse:py-3'
            : 'inline p-0 align-baseline font-medium text-primary underline underline-offset-4 pointer-coarse:-my-3 pointer-coarse:py-3'
        }
        aria-label={title}
      >
        {label}
      </PopoverTrigger>
      <PopoverContent
        align='start'
        className='max-h-[70vh] w-[min(28rem,calc(100vw-1.5rem))] overflow-y-auto'
      >
        <p className='font-semibold'>{title}</p>
        {open ? <Breakdown query={query} need={need} figure={figure} /> : null}
      </PopoverContent>
    </Popover>
  );
}

/**
 * A material line's "Mua hàng" cell (#310), two rows at most: what is already asked (a draft in orange), then the
 * papers as blue numbers (plain text when the person may not open one) beside the small "Mua" button.
 */
export function BuyCell({
  sent,
  draft,
  uom,
  figure,
  ask,
}: {
  readonly sent?: DraftAsk;
  readonly draft?: DraftAsk;
  readonly uom: string;
  /** The stock quantity as the screen writes numbers. */
  readonly figure: (value: number) => string;
  readonly ask?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const paper = (ask: DraftAsk): ReactNode =>
    ask.id ? (
      <Link
        className='text-primary underline-offset-4 hover:underline pointer-coarse:-my-3 pointer-coarse:py-3'
        to={`${REQUEST_PATH}/${encodeURIComponent(ask.id)}`}
      >
        {ask.number}
      </Link>
    ) : (
      <span>{ask.number}</span>
    );
  return (
    <span
      data-mfg-buy
      className='grid justify-items-start gap-0.5 text-13 whitespace-nowrap'
    >
      {sent || draft ? (
        <span className='flex gap-2 font-semibold'>
          {sent ? (
            <span className='text-(--status-info)'>
              {t('manufacturingShort.buy.sent', {
                qty: figure(sent.qty),
                uom,
              })}
            </span>
          ) : null}
          {draft ? (
            <span className='text-(--status-warning)'>
              {t('manufacturingShort.buy.draft', {
                qty: figure(draft.qty),
                uom,
              })}
            </span>
          ) : null}
        </span>
      ) : null}
      {/* In a phone card the button stands at the card's right edge, under the line's arrow. */}
      <span className='flex items-center gap-2 [[data-short-card]_&]:justify-self-stretch'>
        {sent ? paper(sent) : null}
        {draft?.id ? paper(draft) : null}
        {draft && !draft.id ? (
          <span className='text-muted-foreground'>
            ({draft.maker || t('manufacturingShort.buy.machine')})
          </span>
        ) : null}
        {ask ? (
          <span className='[[data-short-card]_&]:ml-auto'>{ask}</span>
        ) : null}
      </span>
    </span>
  );
}
