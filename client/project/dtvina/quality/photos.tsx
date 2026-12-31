import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';

import { AttachmentList } from '#components/attachment-list';
import { recordPath, type RecordComment } from '#components/record-page/model';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';

import { RecordFileSender } from '../record-files.js';
import { INSPECTION } from './model.js';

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
  return (
    <RecordFileSender
      type={INSPECTION}
      recordId={recordId}
      files={files}
      sending={t('dtvInspection.photos.sending')}
      failed={(count) => t('dtvInspection.photos.failed', { count })}
      onKept={() => announceDataChange({ scopes: [PHOTOS] })}
      onDone={onDone}
    />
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
