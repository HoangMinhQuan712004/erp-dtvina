import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Paperclip } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { AttachmentList } from '#components/attachment-list';
import { EmptyState } from '#components/empty-state';
import {
  recordPath,
  type ListedCommentFile,
} from '#components/record-page/model';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';

import { AddFiles, RecordFileSender } from './record-files.js';
import { filesScope } from './use-file-count.js';
import { useFileLabels } from './use-file-labels.js';

interface Page {
  readonly items: readonly ListedCommentFile[];
  readonly nextCursor: string | null;
}

/** The files of one kind, the newest first, a page at a time. */
function FilesOfKind({
  type,
  recordId,
  kind,
}: {
  readonly type: string;
  readonly recordId: string;
  readonly kind: 'media' | 'file';
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const labels = useFileLabels();
  const path = `${recordPath(type, recordId)}/commentFiles?kind=${kind}&limit=60`;
  const read = useListData<{ data: Page }>(path, {
    keepPreviousData: true,
    scopes: [filesScope(type, recordId)],
  });
  const first = read.data?.data;
  // What was read after the first page belongs to that page: a new file begins again.
  const [more, setMore] = useState<{
    readonly of: Page;
    readonly page: Page;
  }>();
  const [busy, setBusy] = useState(false);
  if (!first)
    return read.error ? (
      <p role='alert' className='text-sm text-destructive'>
        {t('dtvFiles.unread')}{' '}
        <Button type='button' variant='outline' size='sm' onClick={read.reload}>
          {t('dtvFiles.retry')}
        </Button>
      </p>
    ) : (
      <Skeleton className='h-24 w-full' />
    );
  const page =
    more?.of === first
      ? { ...more.page, items: [...first.items, ...more.page.items] }
      : first;
  const cursor = page.nextCursor;
  async function next(of: Page, at: string): Promise<void> {
    setBusy(true);
    try {
      const { data } = await api.request<{ data: Page }>({
        path: `${path}&cursor=${encodeURIComponent(at)}`,
      });
      setMore((held) => ({
        of,
        page: {
          items: [...(held?.of === of ? held.page.items : []), ...data.items],
          nextCursor: data.nextCursor,
        },
      }));
    } catch {
      toaster.show({ type: 'error', title: t('dtvFiles.unread') });
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <AttachmentList
        locale={i18n.language}
        labels={labels}
        files={page.items.map((file) => ({
          id: file.id,
          name: file.filename,
          size: file.size,
          url: file.url,
          downloadUrl: file.url,
          image: file.kind === 'image',
        }))}
      />
      {cursor ? (
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='self-start pointer-coarse:min-h-11'
          disabled={busy}
          onClick={() => void next(first, cursor)}
        >
          {t('dtvFiles.more')}
        </Button>
      ) : null}
    </>
  );
}

/**
 * "Tệp đính kèm" of a paper nobody discusses on its page (`record-parts.ts`): every file it was ever given, those of older
 * comments too, and the button that adds more. The core keeps a file in a comment, so a new one goes as a comment without words.
 */
export function FilesTab({
  type,
  recordId,
  count,
}: {
  readonly type: string;
  readonly recordId: string;
  /** Undefined until it is known. */
  readonly count: number | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const [sending, setSending] = useState<readonly File[]>();
  return (
    <div data-slot='dtv-files' className='flex flex-col gap-3 py-2'>
      {sending ? (
        <RecordFileSender
          type={type}
          recordId={recordId}
          files={sending}
          sending={t('dtvFiles.sending')}
          failed={(failed) => t('dtvFiles.failed', { count: failed })}
          onKept={() =>
            announceDataChange({ scopes: [filesScope(type, recordId)] })
          }
          onDone={() => setSending(undefined)}
        />
      ) : (
        <AddFiles busy={false} onFiles={setSending} />
      )}
      {count === 0 ? (
        <EmptyState icon={Paperclip} tone='slate' title={t('dtvFiles.empty')} />
      ) : (
        <>
          <FilesOfKind type={type} recordId={recordId} kind='media' />
          <FilesOfKind type={type} recordId={recordId} kind='file' />
        </>
      )}
    </div>
  );
}
