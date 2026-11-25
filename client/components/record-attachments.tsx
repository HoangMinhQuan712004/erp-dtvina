import { ApiClientError, useApiClient, useToaster } from '@nocobase/app-client';
import { useFileUploadLimit } from '@nocobase/app-plugin-file/client';
import { useLocale, useTranslation } from '@nocobase/i18n/client';
import {
  AlertCircle,
  FileArchive,
  FileAudio,
  FileCode2,
  FileIcon,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Loader2Icon,
  PlusIcon,
  RotateCcw,
} from 'lucide-react';
import {
  useRef,
  useState,
  type ComponentType,
  type DragEvent,
  type ReactElement,
} from 'react';

import { IconTile } from '#components/icon-tile';
import {
  hoverReveal,
  SideSection,
  SideSectionAction,
} from '#components/record-page/side-section';
import { RowActions } from '#components/row-actions';
import type { Tone } from '#components/tone';
import { Button } from '#components/ui/button';
import { ConfirmDialog } from '#components/overlay';
import { Skeleton } from '#components/ui/skeleton';
import {
  FilePreviewDialog,
  FileThumbnail,
  type FileRecord,
} from '#extensions/nocobase-file-component-ui/index';
import { relativeTime } from '#extensions/nocobase-inbox/model';
import { announceDataChange } from '#hooks/use-data-changes';
import { attachmentsScope } from '#components/record-attachments-scope';
import { useListData } from '#hooks/use-list-data';
import { cn } from '#lib/utils';
import { useSubmissions } from '#hooks/use-submissions';

/** One file of a record as `GET /api/documents/:type/records/:id/attachments` lists it. */
export interface RecordAttachment {
  readonly id: string;
  readonly filename: string;
  readonly ext: string;
  readonly mimeType: string;
  readonly size: number;
  readonly uploadedBy: { readonly id: string; readonly name: string };
  readonly createdAt: string;
  /** The authorized download, with the application's base path. */
  readonly contentUrl: string;
}

export interface RecordAttachmentsProps {
  /** The document type or catalog key, as in `/api/documents/:type`. */
  readonly type: string;
  readonly recordId: string;
  /**
   * The viewer may add and remove files now: the record's `update` and an editable state (draft or returned, a catalog
   * record that is on). The server checks both again.
   */
  readonly canEdit: boolean;
  readonly className?: string;
  /**
   * `'side'` (default) is a block of the record's side column; `'main'` is the same block in the narrow page's main
   * column, with the page's own margins and a larger heading (record-side.md).
   */
  readonly placement?: 'side' | 'main';
}

/** Files shown before "Xem thêm N tệp". */
const MAX_VISIBLE = 5;

/** The disk the server stores record files on (server/documents/attachments.ts). */
const DISK = 'local';
/** An upload may take longer than an ordinary write before its answer is unknown (the server's own limit is the size). */
const UPLOAD_TIMEOUT = 10 * 60_000;

const pathOf = (type: string, recordId: string) =>
  `documents/${encodeURIComponent(type)}/records/${encodeURIComponent(recordId)}/attachments`;

function extensionOf(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

/** The FileRecord the UI Library previews; storage `disk` and `key` stay on the server. */
function toFileRecord(file: RecordAttachment): FileRecord {
  return {
    id: file.id,
    disk: '',
    key: '',
    filename: file.filename,
    ext: file.ext,
    mimeType: file.mimeType,
    size: file.size,
    createdAt: file.createdAt,
    updatedAt: file.createdAt,
    contentUrl: file.contentUrl,
  };
}

/** A tile per kind of file, in the identity layer (a square, never a pill); the name beside it says what it is. */
function kindOf(file: RecordAttachment): {
  readonly icon: ComponentType<{ readonly className?: string }>;
  readonly tone: Tone;
} {
  const ext = file.ext || extensionOf(file.filename);
  const mime = file.mimeType;
  if (mime.startsWith('image/')) return { icon: FileImage, tone: 'violet' };
  if (mime === 'application/pdf' || ext === 'pdf')
    return { icon: FileText, tone: 'rose' };
  if (['xls', 'xlsx', 'xlsm', 'csv', 'ods'].includes(ext))
    return { icon: FileSpreadsheet, tone: 'green' };
  if (['doc', 'docx', 'odt', 'rtf', 'txt', 'md'].includes(ext))
    return { icon: FileText, tone: 'blue' };
  if (['zip', 'rar', '7z', 'gz', 'tar'].includes(ext))
    return { icon: FileArchive, tone: 'amber' };
  if (mime.startsWith('audio/')) return { icon: FileAudio, tone: 'magenta' };
  if (mime.startsWith('video/')) return { icon: FileVideo, tone: 'magenta' };
  if (['xml', 'json'].includes(ext) || mime.endsWith('/xml'))
    return { icon: FileCode2, tone: 'teal' };
  return { icon: FileIcon, tone: 'slate' };
}

function isImage(file: RecordAttachment): boolean {
  return (
    file.mimeType.startsWith('image/') &&
    file.mimeType !== 'image/svg+xml' &&
    file.ext !== 'svg'
  );
}

function bytes(size: number, locale: string): string {
  const units = ['B', 'KB', 'MB', 'GB'] as const;
  let value = size;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const number = new Intl.NumberFormat(locale, {
    maximumFractionDigits: unit === 0 ? 0 : 1,
  }).format(value);
  return `${number} ${units[unit] ?? 'B'}`;
}

function reasonOf(error: unknown): string | undefined {
  return error instanceof ApiClientError
    ? (error.reason ?? undefined)
    : undefined;
}

interface Pending {
  readonly key: string;
  readonly name: string;
}

/**
 * The file picker offers what the server's allowlist takes (`ALLOWED_ATTACHMENT_TYPES` in
 * server/documents/attachments.ts); a dropped file is still checked there, which stays the authority.
 */
const ACCEPTED_EXTENSIONS =
  '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.txt,.csv,.png,.jpg,.jpeg,.gif,.webp,.bmp,.tif,.tiff,.heic,.heif,.zip,.7z,.rar,.eml,.msg';

/**
 * "Tệp đính kèm" of a record page (record-page.md, block 7): the record's files newest first, each with a tile by
 * kind (a thumbnail for an image), its size, who added it and when; a click previews it through the UI Library's
 * `FilePreviewDialog`, the "⋮" menu downloads or removes it. "+" (and dropping files on the block) adds files one
 * request each while the viewer may edit. Loads the list itself; fits the 320px side column and a phone.
 */
export function RecordAttachments({
  type,
  recordId,
  canEdit,
  className,
  placement = 'side',
}: RecordAttachmentsProps): ReactElement {
  const { t } = useTranslation();
  const { locale } = useLocale();
  const api = useApiClient();
  const toaster = useToaster();
  const limit = useFileUploadLimit(DISK);
  const path = pathOf(type, recordId);
  const list = useListData<{ data: { items: readonly RecordAttachment[] } }>(
    path,
    { keepPreviousData: true },
  );
  const items = list.data?.data.items ?? [];
  const inputRef = useRef<HTMLInputElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [pending, setPending] = useState<readonly Pending[]>([]);
  const [dragging, setDragging] = useState(false);
  const [previewing, setPreviewing] = useState<number | null>(null);
  const [removing, setRemoving] = useState<RecordAttachment | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // One operation key per file, kept until its upload is confirmed: dropping the same file again after a lost answer
  // retries under that key and stores it once; other files are not held back by it (submission.md; files.md).
  const uploads = useSubmissions({ timeoutMs: UPLOAD_TIMEOUT });
  const files = items.map(toFileRecord);
  const uploading = pending.length > 0;
  const [coarse] = useState(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches,
  );
  const maxBytes = limit.maxFileSizeMb * 1024 * 1024;

  const refusal = (error: unknown, name: string, fallback: string): string => {
    const reason = reasonOf(error);
    if (reason === 'FILE_TOO_LARGE' || reason === 'BODY_TOO_LARGE')
      return t('recordAttachments.errors.FILE_TOO_LARGE', {
        name,
        size: limit.maxFileSizeMb,
      });
    return reason
      ? t(`recordAttachments.errors.${reason}`, {
          defaultValue: fallback,
          name,
        })
      : fallback;
  };

  async function upload(chosen: readonly File[]): Promise<void> {
    if (!canEdit || !chosen.length) return;
    const queue = chosen.map((file, index) => ({
      file,
      key: `${Date.now()}-${index}-${file.name}`,
    }));
    setPending((current) => [
      ...current,
      ...queue.map(({ key, file }) => ({ key, name: file.name })),
    ]);
    let added = false;
    for (const { file, key } of queue) {
      try {
        // The disk's limit, checked here first so a large file is not sent for nothing; the server checks again.
        if (file.size > maxBytes)
          throw new ApiClientError('File too large.', {
            status: 413,
            reason: 'FILE_TOO_LARGE',
            method: 'POST',
            url: path,
          });
        const identity = {
          path,
          name: file.name,
          size: file.size,
          type: file.type,
          lastModified: file.lastModified,
        };
        const sent = await uploads.run(
          JSON.stringify(identity),
          '',
          identity,
          (key, signal) => {
            const body = new FormData();
            body.append('file', file);
            return api
              .request({
                path,
                method: 'POST',
                body,
                headers: { 'Idempotency-Key': key },
                signal,
              })
              .then(() => true);
          },
        );
        // The same file still on its way from an earlier drop.
        if (!sent) continue;
        added = true;
      } catch (error) {
        toaster.show({
          type: 'error',
          title: refusal(
            error,
            file.name,
            t('recordAttachments.uploadFailed', { name: file.name }),
          ),
        });
      } finally {
        setPending((current) => current.filter((item) => item.key !== key));
      }
    }
    if (added) {
      list.reload();
      announceDataChange({ scopes: [attachmentsScope(type, recordId)] });
    }
  }

  async function remove(file: RecordAttachment): Promise<void> {
    setBusyId(file.id);
    try {
      await api.request({
        path: `${path}/${encodeURIComponent(file.id)}`,
        method: 'DELETE',
      });
      setRemoving(null);
      list.reload();
      announceDataChange({ scopes: [attachmentsScope(type, recordId)] });
    } catch (error) {
      toaster.show({
        type: 'error',
        title: refusal(
          error,
          file.filename,
          t('recordAttachments.removeFailed'),
        ),
      });
      // A file another person removed meanwhile is gone either way.
      if (reasonOf(error) === 'ATTACHMENT_NOT_FOUND') {
        setRemoving(null);
        list.reload();
      }
    } finally {
      setBusyId(null);
    }
  }

  const dropHandlers = canEdit
    ? {
        onDragOver: (event: DragEvent) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          setDragging(true);
        },
        onDragLeave: () => setDragging(false),
        onDrop: (event: DragEvent) => {
          setDragging(false);
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          void upload([...event.dataTransfer.files]);
        },
      }
    : {};

  let body: ReactElement;
  if (list.error && !list.data) {
    body = (
      <div
        role='alert'
        className='flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm'
      >
        <AlertCircle className='size-4 shrink-0 text-destructive' aria-hidden />
        <span className='min-w-0 flex-1'>
          {t('recordAttachments.loadFailed')}
        </span>
        <Button variant='outline' size='sm' onClick={list.reload}>
          <RotateCcw aria-hidden />
          {t('recordAttachments.retry')}
        </Button>
      </div>
    );
  } else if (!list.data) {
    body = (
      <div
        className='flex flex-col gap-2'
        role='status'
        aria-label={t('recordAttachments.loading')}
      >
        {[0, 1].map((row) => (
          <div key={row} className='flex items-center gap-2'>
            <Skeleton className='size-8 rounded-md' />
            <div className='flex flex-1 flex-col gap-1'>
              <Skeleton className='h-3.5 w-3/4' />
              <Skeleton className='h-3 w-1/2' />
            </div>
          </div>
        ))}
      </div>
    );
  } else if (!items.length && !uploading) {
    body = (
      <p className='text-sm text-muted-foreground'>
        {canEdit
          ? coarse
            ? t('recordAttachments.emptyLineTouch')
            : t('recordAttachments.emptyLineEditable')
          : t('recordAttachments.emptyLineReadOnly')}
      </p>
    );
  } else {
    body = (
      <ul
        className='flex min-w-0 flex-col'
        aria-label={t('recordAttachments.title')}
      >
        {pending.map((item) => (
          <li
            key={item.key}
            className='flex min-w-0 items-center gap-2 py-1.5'
            aria-busy='true'
          >
            <span className='flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground'>
              <Loader2Icon className='size-4 animate-spin' aria-hidden />
            </span>
            <span className='min-w-0 flex-1 truncate text-sm text-muted-foreground'>
              {t('recordAttachments.uploading', { name: item.name })}
            </span>
          </li>
        ))}
        {(expanded ? items : items.slice(0, MAX_VISIBLE)).map((file, index) => {
          const kind = kindOf(file);
          const full = new Intl.DateTimeFormat(locale, {
            dateStyle: 'medium',
            timeStyle: 'short',
          }).format(new Date(file.createdAt));
          return (
            <li
              key={file.id}
              className='group/item flex min-h-11 min-w-0 items-center gap-2 rounded-md py-1'
            >
              <button
                type='button'
                className='flex min-w-0 flex-1 items-center gap-2 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring'
                aria-label={t('recordAttachments.previewName', {
                  name: file.filename,
                })}
                onClick={() => setPreviewing(index)}
              >
                {isImage(file) ? (
                  <span className='size-8 shrink-0 overflow-hidden rounded-md bg-muted'>
                    <FileThumbnail file={toFileRecord(file)} alt='' />
                  </span>
                ) : (
                  <IconTile icon={kind.icon} tone={kind.tone} size={32} />
                )}
                <span className='flex min-w-0 flex-1 flex-col'>
                  <span
                    className='truncate text-sm font-medium hover:underline'
                    title={file.filename}
                  >
                    {file.filename}
                  </span>
                  {/* Size, person and time side by side, never joined by a dot (DESIGN.md "Don't"). */}
                  <span className='flex min-w-0 flex-wrap gap-x-2 text-xs text-muted-foreground'>
                    <span className='tabular-nums'>
                      {bytes(file.size, locale)}
                    </span>
                    <span className='min-w-0 truncate'>
                      {file.uploadedBy.name ||
                        t('recordAttachments.unknownUser')}
                    </span>
                    <time dateTime={file.createdAt} title={full}>
                      {relativeTime(file.createdAt, locale)}
                    </time>
                  </span>
                </span>
              </button>
              <div className={hoverReveal}>
                <RowActions
                  label={t('recordAttachments.actions', {
                    name: file.filename,
                  })}
                  actions={[
                    {
                      key: 'preview',
                      label: t('recordAttachments.preview'),
                      onClick: () => setPreviewing(index),
                    },
                    {
                      key: 'download',
                      label: t('recordAttachments.download'),
                      render: (
                        <a href={file.contentUrl} download={file.filename} />
                      ),
                    },
                    canEdit && {
                      key: 'remove',
                      label: t('recordAttachments.remove'),
                      destructive: true,
                      disabled: busyId === file.id,
                      onClick: () => setRemoving(file),
                    },
                  ]}
                />
              </div>
            </li>
          );
        })}
        {!expanded && items.length > MAX_VISIBLE ? (
          <li>
            <Button
              variant='ghost'
              size='sm'
              className='w-full'
              onClick={() => setExpanded(true)}
            >
              {t('recordAttachments.showMore', {
                count: items.length - MAX_VISIBLE,
              })}
            </Button>
          </li>
        ) : null}
      </ul>
    );
  }

  return (
    <SideSection
      dataSlot='record-attachments'
      placement={placement}
      title={t('recordAttachments.title')}
      count={items.length}
      className={cn(
        dragging && 'bg-accent ring-2 ring-primary ring-inset',
        className,
      )}
      sectionProps={dropHandlers}
      action={
        canEdit ? (
          <>
            <SideSectionAction
              icon={uploading ? Loader2Icon : PlusIcon}
              busy={uploading}
              label={t('recordAttachments.add')}
              title={t('recordAttachments.limit', {
                size: limit.maxFileSizeMb,
              })}
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
            />
            <input
              ref={inputRef}
              type='file'
              multiple
              hidden
              accept={ACCEPTED_EXTENSIONS}
              data-testid='record-attachments-input'
              onChange={(event) => {
                const chosen = [...(event.target.files ?? [])];
                event.target.value = '';
                void upload(chosen);
              }}
            />
          </>
        ) : null
      }
    >
      {body}
      <FilePreviewDialog
        files={files}
        initialIndex={previewing ?? 0}
        open={previewing !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewing(null);
        }}
      />
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        busy={busyId !== null}
        eyebrow={t('recordAttachments.title')}
        title={t('recordAttachments.removeTitle')}
        description={t('recordAttachments.removeDescription', {
          name: removing?.filename ?? '',
        })}
        cancelLabel={t('recordAttachments.cancel')}
        confirmLabel={t('recordAttachments.removeConfirm')}
        onConfirm={() => {
          if (removing) void remove(removing);
        }}
      />
    </SideSection>
  );
}
