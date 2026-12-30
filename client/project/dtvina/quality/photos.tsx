import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useRef, type ReactElement } from 'react';

import { AttachmentList } from '#components/attachment-list';
import { useCommentUploads } from '#components/record-page/comment-upload';
import { recordPath, type RecordComment } from '#components/record-page/model';
import { Spinner } from '#components/ui/spinner';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';

import { INSPECTION } from './model.js';

const NONE = (): readonly never[] => [];
/** Announced once the pictures of an inspection are kept. */
const PHOTOS = `documents/${INSPECTION}/photos`;

/** Sends the pictures chosen on the form to the saved inspection, as a comment of it: the files of a record are the core's. */
export function PhotoSender({
  recordId,
  files,
  onDone,
}: {
  readonly recordId: string;
  readonly files: readonly File[];
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const { items, add } = useCommentUploads(INSPECTION, recordId, NONE);
  const begun = useRef(false);
  const ended = useRef(false);
  useEffect(() => {
    if (begun.current) return;
    begun.current = true;
    add(files);
  }, [add, files]);
  useEffect(() => {
    if (
      ended.current ||
      !items.length ||
      items.some(({ state }) => state === 'sending')
    )
      return;
    ended.current = true;
    void (async () => {
      const fileIds = items.flatMap(({ file }) => (file ? [file.id] : []));
      let kept = 0;
      try {
        if (fileIds.length) {
          const path = `${recordPath(INSPECTION, recordId)}/comments`;
          const json = { body: '', mentions: [], fileIds };
          await submission.run({ path, body: json }, (key) =>
            api
              .request({
                path,
                method: 'POST',
                headers: { 'Idempotency-Key': key },
                json,
              })
              .then(() => true),
          );
          kept = fileIds.length;
          announceDataChange({ scopes: [PHOTOS] });
        }
      } catch {
        // Said below: the inspection itself is saved.
      }
      if (kept < files.length)
        toaster.show({
          type: 'error',
          title: t('dtvInspection.photos.failed', {
            count: files.length - kept,
          }),
        });
      onDone();
    })();
  }, [api, files, items, onDone, recordId, submission, t, toaster]);
  return (
    <p
      role='status'
      className='flex items-center gap-2 py-6 text-sm text-muted-foreground'
    >
      <Spinner />
      {t('dtvInspection.photos.sending')}
    </p>
  );
}

/** The pictures of an inspection, from its comments, where more are added. */
export function InspectionPhotos({
  recordId,
}: {
  readonly recordId: string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const comments = useListData<{
    data: { items: readonly RecordComment[] };
  }>(`${recordPath(INSPECTION, recordId)}/comments?limit=50`, {
    scopes: [PHOTOS],
  }).data?.data.items;
  const word = (key: string): string => t(`dtvInspection.photos.${key}`);
  const files = (comments ?? []).flatMap((comment) =>
    comment.files.filter(({ kind }) => kind === 'image'),
  );
  if (!files.length) return null;
  return (
    <section className='flex flex-col gap-2'>
      <h3 className='text-sm font-semibold'>
        {t('dtvInspection.photos.title')}
      </h3>
      <AttachmentList
        locale={i18n.language}
        labels={{
          title: word('title'),
          images: word('title'),
          files: word('title'),
          pending: word('title'),
          upload: word('add'),
          preview: word('open'),
          download: word('download'),
          remove: word('drop'),
          uploading: word('sending'),
          removeTitle: word('drop'),
          removeDescription: word('drop'),
          removeConfirm: word('drop'),
          cancel: word('drop'),
          previous: word('previous'),
          next: word('next'),
        }}
        files={files.map((file) => ({
          id: file.id,
          name: file.filename,
          size: file.size,
          url: file.url,
          downloadUrl: file.url,
          image: true,
        }))}
      />
    </section>
  );
}
