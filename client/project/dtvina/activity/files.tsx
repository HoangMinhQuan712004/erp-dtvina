import { resolveAppUrl } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Paperclip, X } from 'lucide-react';
import { useRef, type ReactElement } from 'react';

import { AttachmentList } from '#components/attachment-list';
import { FormDialog, OverlayHeader, TileLead } from '#components/overlay';
import { kindOfName } from '#components/record-page/comment-upload';
import { recordPath } from '#components/record-page/model';
import { Button } from '#components/ui/button';

import type { Activity } from '../../../../server/project/dtvina/activity/kinds.js';
import { fileKey } from '../file-key.js';
import { AddFiles, RecordFileSender } from '../record-files.js';
import { useFileLabels } from '../use-file-labels.js';
import type { ActivityBox } from './model.js';
import { useActivityWrite } from './use-activity-write.js';

const CUSTOMER = 'customer';

/** "Tệp đính kèm" of a form: the files wait here and are sent once the work is saved. */
export function FilesField({
  files,
  busy,
  onChange,
}: {
  readonly files: readonly File[];
  readonly busy: boolean;
  readonly onChange: (files: readonly File[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className='col-span-full flex flex-col gap-2'>
      <span className='text-[13px] font-medium'>{t('dtvFiles.title')}</span>
      {files.length ? (
        <ul className='flex flex-wrap gap-2 text-sm'>
          {files.map((file) => (
            <li
              key={fileKey(file)}
              className='flex max-w-full min-w-0 items-center gap-1 rounded-md border py-1 pr-1 pl-2'
            >
              <span className='min-w-0 truncate'>{file.name}</span>
              <Button
                type='button'
                variant='ghost'
                size='icon-xs'
                className='pointer-coarse:size-11'
                disabled={busy}
                aria-label={t('dtvActivity.files.remove', { name: file.name })}
                onClick={() => onChange(files.filter((one) => one !== file))}
              >
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <AddFiles busy={busy} held={files} onFiles={onChange} />
    </div>
  );
}

/** The files of a piece of work, kept with its customer. */
export function ActivityFiles({
  activity,
}: {
  readonly activity: Activity;
}): ReactElement | null {
  const { i18n } = useTranslation();
  const labels = useFileLabels();
  if (!activity.files.length) return null;
  return (
    <AttachmentList
      locale={i18n.language}
      labels={labels}
      files={activity.files.map((file) => {
        const url = resolveAppUrl(
          `/api/${recordPath(CUSTOMER, activity.customerId)}/commentFiles/${encodeURIComponent(file.id)}/content`,
        );
        return {
          id: file.id,
          name: file.name,
          size: file.size,
          url,
          downloadUrl: url,
          image: kindOfName(file.name) === 'image',
        };
      })}
    />
  );
}

/** Sends the files chosen on a form to the customer of the saved work, and keeps them with it. */
export function FilesDialog({
  box,
  onBox,
}: {
  readonly box: Extract<ActivityBox, { view: 'files' }>;
  readonly onBox: (box: ActivityBox | undefined) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { write } = useActivityWrite();
  const { activity, files, back } = box;
  const shown = useRef(activity);
  return (
    <FormDialog
      open
      busy
      onClose={() => undefined}
      size='md'
      header={
        <OverlayHeader
          lead={<TileLead icon={Paperclip} tone='orange' />}
          eyebrow={activity.code}
          title={t('dtvFiles.title')}
        />
      }
      footer={null}
    >
      <RecordFileSender
        type={CUSTOMER}
        recordId={activity.customerId}
        files={files}
        body={t('dtvActivity.files.comment', {
          code: activity.code,
          kind: t(`dtvActivity.kinds.${activity.kind}`),
        })}
        sending={t('dtvFiles.sending')}
        failed={(count) => t('dtvActivity.files.failed', { count })}
        onKept={async (fileIds) => {
          const saved = await write(
            `/${encodeURIComponent(activity.id)}/files`,
            'POST',
            { fileIds },
            'dtvActivity.files.saved',
          );
          // Said as files that were not kept.
          if (!saved) throw new Error('FILES_NOT_KEPT');
          shown.current = saved;
        }}
        onDone={() =>
          onBox(back ? { view: 'detail', activity: shown.current } : undefined)
        }
      />
    </FormDialog>
  );
}
