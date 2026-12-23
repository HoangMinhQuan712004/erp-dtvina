import { useTranslation } from '@nocobase/i18n/client';
import { AlertCircleIcon, ArrowUpRightIcon, ReplyIcon } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { PersonAvatar } from '#components/person-avatar';
import { FileCard, MediaTile } from '#components/record-page/comment-item';
import { CommentViewer } from '#components/record-page/comment-viewer';
import {
  bundlePath,
  commentParts,
  isStatus,
  previewRecord,
  recordPath,
  type CommentFile,
  type RecordComment,
  type RecordPageBundle,
} from '#components/record-page/model';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { FilePreviewDialog } from '#extensions/nocobase-file-component-ui/index';
import { useListData } from '#hooks/use-list-data';
import { useOriginState } from '#lib/return-origin';
import { cn } from 'cn';
import { ApiClientError } from '@nocobase/app-client';

import { RecordLink } from './inbox-link.js';
import { relativeTime } from './model.js';
import type { InboxRow } from './rows.js';

/** How many comments the pane reads: the one the notice names is in the newest of them or it is gone or older. */
const COMMENT_WINDOW = 50;

/** `/records/<type>/<id>?comment=<id>`, the address a mention notice carries (server/record-page/notify.ts). */
function parseMention(
  href: string,
): { type: string; id: string; commentId: string | null } | null {
  const match = /^\/records\/([^/?#]+)\/([^/?#]+)(?:\?([^#]*))?/u.exec(href);
  if (!match) return null;
  return {
    type: decodeURIComponent(match[1]),
    id: decodeURIComponent(match[2]),
    commentId: new URLSearchParams(match[3] ?? '').get('comment'),
  };
}

function field(record: Readonly<Record<string, unknown>>, names: string[]) {
  for (const name of names) {
    const value = record[name];
    if (typeof value === 'string' && value) return value;
  }
  return undefined;
}

function CommentView({
  comment,
  highlighted,
  flat = false,
}: {
  readonly comment: RecordComment;
  readonly highlighted: boolean;
  /** Inside a card of the pane: no frame of its own. */
  readonly flat?: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const media = comment.files.filter((file) => file.kind !== 'file');
  const documents = comment.files.filter((file) => file.kind === 'file');
  const [viewing, setViewing] = useState<number | null>(null);
  const [preview, setPreview] = useState<CommentFile | null>(null);
  return (
    <li
      data-slot='mention-comment'
      data-target={highlighted || undefined}
      className={
        flat
          ? 'grid gap-1.5'
          : 'grid gap-1.5 rounded-lg border bg-card p-4 data-[target]:border-primary/40 data-[target]:bg-accent'
      }
    >
      <div className='flex min-w-0 items-center gap-2'>
        <PersonAvatar
          id={comment.author.id}
          name={comment.author.name}
          size={32}
          decorative
        />
        <span className='min-w-0 truncate text-sm font-semibold'>
          {comment.author.name}
        </span>
        <time
          dateTime={comment.createdAt}
          title={new Date(comment.createdAt).toLocaleString(i18n.language)}
          className='shrink-0 text-xs text-muted-foreground'
        >
          {relativeTime(comment.createdAt, i18n.language)}
        </time>
      </div>
      {comment.replyTo ? (
        <p
          data-slot='mention-quote'
          className='flex min-w-0 items-center gap-2 rounded-md bg-muted px-2.5 py-1 text-sm text-muted-foreground'
        >
          <ReplyIcon className='size-3.5 shrink-0' aria-hidden='true' />
          {comment.replyTo.deleted ? (
            <span className='italic'>
              {t('recordPage.comments.reply.gone')}
            </span>
          ) : (
            <>
              <span className='shrink-0 font-medium'>
                {comment.replyTo.author}
              </span>
              <span className='min-w-0 truncate'>
                {comment.replyTo.excerpt}
              </span>
            </>
          )}
        </p>
      ) : null}
      <p className='text-sm leading-6 whitespace-pre-wrap wrap-anywhere'>
        {commentParts(comment.body, comment.mentions).map((part) =>
          part.kind === 'text' ? (
            <span key={part.at}>{part.text}</span>
          ) : (
            <span key={part.at} className='font-medium text-primary'>
              @{part.person.name}
            </span>
          ),
        )}
      </p>
      {media.length ? (
        <div className='grid grid-cols-2 gap-2 sm:flex sm:flex-wrap'>
          {media.map((file, index) => (
            <MediaTile
              key={file.id}
              file={file}
              onOpen={() => setViewing(index)}
            />
          ))}
        </div>
      ) : null}
      {documents.length ? (
        <div className='flex max-w-full flex-wrap gap-2'>
          {documents.map((file) => (
            <FileCard
              key={file.id}
              file={file}
              onOpen={() => setPreview(file)}
            />
          ))}
        </div>
      ) : null}
      <CommentViewer
        files={media.map((file) => ({
          ...file,
          author: comment.author.name,
          createdAt: comment.createdAt,
        }))}
        index={viewing}
        onIndex={setViewing}
      />
      {preview ? (
        <FilePreviewDialog
          files={[previewRecord(preview)]}
          open
          onOpenChange={(open) => {
            if (!open) setPreview(null);
          }}
        />
      ) : null}
    </li>
  );
}

/**
 * A mention's reading pane (inbox.md rule 20): the comment that named the viewer, read now from the record's own
 * comments API (the notice never holds the text), a short summary of the record and a big button to open it. The
 * record and the comments load apart, so each shows when it arrives; no right to the record, or a deleted comment,
 * is said in words and the button stays.
 */
export function MentionBody({
  row,
  onGo,
  head,
}: {
  readonly row: InboxRow;
  readonly onGo?: ((row: InboxRow, to: string) => void) | undefined;
  /**
   * The two-column pane's head (inbox.md rule 21), given the label of the button that opens the record ("Mở khách hàng
   * KH00002"): the pane draws its own frame, so the big button and the padding of the drawer's body are left out and
   * the sections become cards.
   */
  readonly head?: ((openLabel: string) => ReactNode) | undefined;
}): ReactElement {
  const flat = head !== undefined;
  const { t, i18n } = useTranslation();
  const origin = useOriginState(t('inboxPage.title'));
  const target = row.href ? parseMention(row.href) : null;
  const type = target?.type ?? '';
  const id = target?.id ?? '';
  const bundle = useListData<{ data: RecordPageBundle }>(bundlePath(type, id), {
    active: target !== null,
  });
  const comments = useListData<{
    data: { items: readonly RecordComment[]; nextCursor: string | null };
  }>(`${recordPath(type, id)}/comments?limit=${COMMENT_WINDOW}`, {
    active: target !== null,
  });
  const record = bundle.data?.data;
  const typeName = record
    ? t(record.type.title, { defaultValue: record.type.title })
    : null;
  const label = record
    ? (field(record.record, ['number', 'code']) ?? undefined)
    : undefined;
  const name = record
    ? field(record.record, ['name', 'title', 'fullName', 'displayName'])
    : undefined;
  const status = record ? record.record.status : undefined;
  const forbidden = (error: unknown): boolean =>
    error instanceof ApiClientError && [401, 403, 404].includes(error.status);

  const items = comments.data?.data.items;
  const named = target?.commentId
    ? items?.find((comment) => comment.id === target.commentId)
    : undefined;
  const shown = named ? [named] : (items ?? []).slice(0, 3);

  const openLabel =
    typeName && label
      ? t('inboxPage.pane.openNamed', { type: typeName, label })
      : t(
          `inboxPage.drawer.openTarget.${row.kind === 'mention' ? 'mention' : 'other'}`,
        );

  const cardClass = flat
    ? 'rounded-xl border bg-card px-[1.125rem] py-4'
    : undefined;
  return (
    <div
      data-slot='mention-body'
      className={
        flat
          ? 'grid min-w-0 grid-cols-1 content-start gap-3.5'
          : 'grid min-w-0 grid-cols-1 content-start gap-4 p-5'
      }
    >
      {head ? head(openLabel) : null}
      {row.href && !flat ? (
        <Button
          size='lg'
          data-action='open-target'
          className='w-full pointer-coarse:min-h-12 sm:w-fit'
          nativeButton={false}
          render={
            <RecordLink to={row.href} row={row} origin={origin} onGo={onGo} />
          }
        >
          {openLabel}
          <ArrowUpRightIcon data-icon='inline-end' />
        </Button>
      ) : null}

      <section
        aria-label={t('inboxPage.pane.comment')}
        className={cn('grid gap-2', cardClass)}
      >
        <h3 className='text-xs font-semibold tracking-wider text-muted-foreground uppercase'>
          {t('inboxPage.pane.comment')}
        </h3>
        {comments.error && !items ? (
          <p
            role='status'
            data-slot='mention-comment-missing'
            className='flex items-center gap-2 rounded-lg border p-3 text-sm text-muted-foreground'
          >
            <AlertCircleIcon className='size-4 shrink-0' aria-hidden='true' />
            {forbidden(comments.error)
              ? t('inboxPage.pane.noAccess')
              : t('inboxPage.pane.commentFailed')}
          </p>
        ) : !items ? (
          <Skeleton className='h-24 w-full' />
        ) : shown.length === 0 ? (
          <p
            role='status'
            data-slot='mention-comment-missing'
            className='rounded-lg border p-3 text-sm text-muted-foreground'
          >
            {t('inboxPage.pane.commentGone')}
          </p>
        ) : (
          <>
            {!named && target?.commentId ? (
              <p
                data-slot='mention-comment-missing'
                className='text-sm text-muted-foreground'
              >
                {t('inboxPage.pane.commentGoneLatest')}
              </p>
            ) : null}
            <ul className='grid gap-2'>
              {shown.map((comment) => (
                <CommentView
                  key={comment.id}
                  comment={comment}
                  highlighted={comment === named}
                  flat={flat}
                />
              ))}
            </ul>
          </>
        )}
      </section>

      <section
        aria-label={t('inboxPage.pane.record')}
        className={cn('grid gap-2', cardClass)}
        data-slot='mention-record'
      >
        <h3 className='text-xs font-semibold tracking-wider text-muted-foreground uppercase'>
          {t('inboxPage.pane.record')}
        </h3>
        {bundle.error && !record ? (
          <p className='text-sm text-muted-foreground'>
            {forbidden(bundle.error)
              ? t('inboxPage.pane.noAccess')
              : t('inboxPage.pane.recordFailed')}
          </p>
        ) : !record ? (
          <Skeleton className='h-16 w-full' />
        ) : (
          <dl className='grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[auto_1fr]'>
            <dt className='text-muted-foreground'>
              {t('inboxPage.pane.type')}
            </dt>
            <dd>{typeName}</dd>
            {label ? (
              <>
                <dt className='text-muted-foreground'>
                  {t('inboxPage.pane.code')}
                </dt>
                <dd className='font-medium'>{label}</dd>
              </>
            ) : null}
            {name && name !== label ? (
              <>
                <dt className='text-muted-foreground'>
                  {t('inboxPage.pane.name')}
                </dt>
                <dd className='wrap-anywhere'>{name}</dd>
              </>
            ) : null}
            {isStatus(status) ? (
              <>
                <dt className='text-muted-foreground'>
                  {t('inboxPage.pane.status')}
                </dt>
                <dd>
                  <StatusBadge status={status} size='sm'>
                    {t(`docs.statuses.${status}`)}
                  </StatusBadge>
                </dd>
              </>
            ) : null}
            <dt className='text-muted-foreground'>
              {t('inboxPage.drawer.received')}
            </dt>
            <dd>
              <time dateTime={row.at}>
                {new Date(row.at).toLocaleString(i18n.language)}
              </time>
            </dd>
          </dl>
        )}
      </section>
    </div>
  );
}
