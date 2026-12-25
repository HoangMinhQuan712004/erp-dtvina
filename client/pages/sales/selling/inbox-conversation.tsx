import { useTranslation } from '@nocobase/i18n/client';
import { ArrowLeft, ArrowUpRight, Ellipsis, Loader2 } from 'lucide-react';
import {
  lazy,
  Suspense,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import { useOverlayClose } from '#components/overlay';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { useIsMobile } from '#hooks/use-mobile';
import { RecordLink } from '#extensions/nocobase-inbox/inbox-link';
import type { InboxRow } from '#extensions/nocobase-inbox/rows';
import { useOriginState } from '#lib/return-origin';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useMoney } from '../../purchasing/shared-hooks.js';
import { QUOTATION_KEY, QUOTATION_PATH } from './config.js';
import { useConversation, type LostWords } from './conversation-data.js';
import ConversationView from './conversation.js';
import { LostDialog } from './lost-dialog.js';
import type { MailAgain } from './mail-reader.js';
import { useOrderFromQuotation } from './use-order-from-quotation.js';

const RequoteDialog = lazy(() => import('./requote-dialog.js'));
const SendQuotationDialog = lazy(async () => ({
  default: (await import('./send-dialog.js')).SendQuotationDialog,
}));

export interface ReplyMessageProps {
  readonly row: InboxRow;
  readonly onGo?: ((row: InboxRow, to: string) => void) | undefined;
  readonly onRead: (row: InboxRow, read: boolean) => void;
  readonly onDelete: (row: InboxRow) => void;
  /** The drawer's row of icon buttons. */
  readonly bar?: ReactNode;
}

/** `/sales/quotations/<id>?mail=<mailId>`, as the notice carries it (`server/sales/reply-notify.ts`). */
function aboutOf(href: string): { id: string; mail: string | undefined } {
  const [route = '', query = ''] = href.split('?');
  return {
    id: decodeURIComponent(route.split('/').pop() ?? ''),
    mail: new URLSearchParams(query).get('mail') ?? undefined,
  };
}

/**
 * A customer's answer in Hộp thư: the quotation and its total above, the whole conversation, and the box to answer
 * with what can be done with the message under it.
 */
export default function ReplyMessage({
  row,
  onGo,
  onRead,
  onDelete,
  bar,
}: ReplyMessageProps): ReactElement {
  const { t } = useTranslation();
  const { id, mail } = aboutOf(row.href ?? '');
  const read = useConversation(id, mail);
  const data = read.data;
  const origin = useOriginState(t('inboxPage.title'));
  const to = `${QUOTATION_PATH}/${encodeURIComponent(id)}${mail ? `?mail=${encodeURIComponent(mail)}` : ''}`;
  const money = useMoney(
    data?.quotation.currency ?? '',
    data?.quotation.base ?? '',
  );
  const ordering = useOrderFromQuotation(id, data?.quotation.number ?? '');
  const canSend = useDocumentCan(QUOTATION_KEY, 'submit').can;
  const canCreate = useDocumentCan(QUOTATION_KEY, 'create').can;
  const [requoting, setRequoting] = useState(false);
  const [losing, setLosing] = useState<{ words: LostWords | null }>();
  const [sending, setSending] = useState<MailAgain>();
  // A phone opens the message over the whole screen: its own way back and "⋯" stand for the drawer's row and the tools.
  const compact = useIsMobile() && Boolean(bar);
  const overlay = useOverlayClose();
  const about = data?.letters.find((one) => one.id === mail);
  const bounced = about?.direction === 'out' && about.status === 'failed';

  const title = t(
    bounced ? 'inboxPage.pane.bounceTitle' : 'inboxPage.pane.replyTitle',
  );
  const readLabel = t(
    row.unread ? 'inboxPage.actions.markRead' : 'inboxPage.actions.markUnread',
  );
  const numberLink = data ? (
    <RecordLink
      to={to}
      row={row}
      origin={origin}
      onGo={onGo}
      className='font-semibold text-primary hover:underline'
    >
      {data.quotation.number}
    </RecordLink>
  ) : null;
  const total =
    data && data.quotation.total !== null ? (
      <b
        data-slot='inbox-reply-total'
        className='shrink-0 text-3xl leading-tight font-semibold tracking-tight tabular-nums max-sm:text-xl'
      >
        {money(data.quotation.total)}
      </b>
    ) : null;

  const tools = (
    <div className='flex flex-wrap items-center gap-1.5'>
      {data ? (
        <Button
          variant='outline'
          size='lg'
          className='!border-border !px-4 !text-foreground pointer-coarse:h-11'
          nativeButton={false}
          render={<RecordLink to={to} row={row} origin={origin} onGo={onGo} />}
        >
          <ArrowUpRight data-icon='inline-start' />
          {t('inboxPage.pane.openQuotation')}
        </Button>
      ) : null}
      <span className='flex-1' />
      <Button
        type='button'
        variant='ghost'
        className='text-muted-foreground pointer-coarse:h-11'
        onClick={() => onRead(row, row.unread)}
      >
        {readLabel}
      </Button>
      <Button
        type='button'
        variant='ghost'
        className='text-muted-foreground pointer-coarse:h-11'
        onClick={() => onDelete(row)}
      >
        {t('inboxPage.actions.delete')}
      </Button>
    </div>
  );

  return (
    <div
      data-testid='inbox-pane-frame'
      data-slot='inbox-reply'
      className='flex h-full min-h-0 flex-col bg-muted/40'
    >
      {compact ? (
        <div
          data-slot='inbox-pane-head'
          className='flex shrink-0 items-center gap-1 border-b bg-card py-2.5 pr-3 pl-1.5'
        >
          <Button
            type='button'
            variant='ghost'
            size='icon'
            className='size-11 shrink-0'
            aria-label={t('inboxPage.pane.back')}
            onClick={() => overlay.requestClose()}
          >
            <ArrowLeft className='size-5' />
          </Button>
          <div className='min-w-0 flex-1'>
            <h2 className='truncate font-heading text-[17px] font-semibold tracking-tight'>
              {title}
            </h2>
            {data ? (
              <p className='truncate text-muted-foreground'>
                {data.quotation.customer}
              </p>
            ) : null}
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant='outline'
                  size='icon'
                  className='size-11 shrink-0'
                  aria-label={t('inboxPage.more')}
                />
              }
            >
              <Ellipsis />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='w-52'>
              {data ? (
                <DropdownMenuItem
                  className='min-h-11'
                  render={
                    <RecordLink to={to} row={row} origin={origin} onGo={onGo} />
                  }
                >
                  {t('inboxPage.pane.openQuotation')}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                className='min-h-11'
                onClick={() => onRead(row, row.unread)}
              >
                {readLabel}
              </DropdownMenuItem>
              <DropdownMenuItem
                className='min-h-11'
                onClick={() => onDelete(row)}
              >
                {t('inboxPage.actions.delete')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : bar ? (
        <div className='shrink-0 px-4'>{bar}</div>
      ) : null}
      {compact ? (
        data ? (
          <div className='flex shrink-0 items-center gap-3 px-4 py-3'>
            {numberLink}
            <span className='flex-1' />
            {total}
          </div>
        ) : null
      ) : (
        <div
          data-slot='inbox-pane-head'
          className='flex shrink-0 items-start gap-4 px-7 pt-5 pb-4 max-lg:px-4 max-lg:pt-1 max-lg:pb-3'
        >
          <div className='min-w-0 flex-1'>
            <h2 className='font-heading text-xl font-semibold tracking-tight max-sm:text-[17px]'>
              {title}
            </h2>
            {data ? (
              <p className='mt-1 flex flex-wrap gap-x-3.5 text-muted-foreground'>
                {numberLink}
                <span className='min-w-0 break-words'>
                  {data.quotation.customer}
                </span>
              </p>
            ) : null}
          </div>
          {total}
        </div>
      )}
      {data ? (
        <ConversationView
          quotationId={id}
          data={data}
          reload={read.reload}
          asked={mail}
          onOrder={ordering.start}
          onLost={(words) => setLosing({ words })}
          onRequote={
            canCreate && canSend ? () => setRequoting(true) : undefined
          }
          onResend={data.can.order && canSend ? setSending : undefined}
          scrollClassName='px-7 pb-2.5 max-lg:px-4'
          footClassName='border-t bg-card px-7 py-3.5 max-lg:px-4 max-lg:pb-[max(0.875rem,env(safe-area-inset-bottom))]'
          foot={compact ? undefined : tools}
        />
      ) : read.error ? (
        <div className='flex flex-1 flex-col justify-between gap-4'>
          <p className='px-7 text-muted-foreground max-lg:px-4'>
            {t('inboxPage.pane.replyGone')}
          </p>
          {compact ? null : (
            <div className='border-t bg-card px-7 py-3.5 max-lg:px-4'>
              {tools}
            </div>
          )}
        </div>
      ) : (
        <div className='flex flex-1 items-center justify-center'>
          <Loader2 aria-hidden className='size-5 animate-spin' />
        </div>
      )}
      {ordering.dialog}
      {requoting ? (
        <Suspense fallback={null}>
          <RequoteDialog recordId={id} onClose={() => setRequoting(false)} />
        </Suspense>
      ) : null}
      {losing && data ? (
        <LostDialog
          recordId={id}
          number={data.quotation.number}
          words={losing.words}
          onClose={() => setLosing(undefined)}
          onDone={() => setLosing(undefined)}
        />
      ) : null}
      {sending && data ? (
        <Suspense fallback={null}>
          <SendQuotationDialog
            recordId={id}
            number={data.quotation.number}
            again={sending}
            onClose={() => setSending(undefined)}
            onDone={() => setSending(undefined)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
