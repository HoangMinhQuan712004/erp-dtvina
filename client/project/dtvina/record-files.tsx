import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Paperclip } from 'lucide-react';
import { useEffect, useRef, type ReactElement } from 'react';

import {
  FILE_ACCEPT,
  MAX_ITEMS,
  useCommentUploads,
} from '#components/record-page/comment-upload';
import { recordPath } from '#components/record-page/model';
import { Button } from '#components/ui/button';
import { Spinner } from '#components/ui/spinner';

import { fileKey } from './file-key.js';

const NONE = (): readonly never[] => [];

/**
 * Sends the files chosen on a form to a saved record, as a comment of it: the files of a record are the core's. `onKept` hears
 * which were kept, before `onDone`; the record itself is saved already, so what fails is only said.
 */
export function RecordFileSender({
  type,
  recordId,
  files,
  body = '',
  sending,
  failed,
  onKept,
  onDone,
}: {
  readonly type: string;
  readonly recordId: string;
  readonly files: readonly File[];
  /** The words of the comment. */
  readonly body?: string;
  readonly sending: string;
  readonly failed: (count: number) => string;
  readonly onKept: (fileIds: readonly string[]) => Promise<void> | void;
  readonly onDone: () => void;
}): ReactElement {
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const { items, add } = useCommentUploads(type, recordId, NONE);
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
          const path = `${recordPath(type, recordId)}/comments`;
          const json = { body, mentions: [], fileIds };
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
          await onKept(fileIds);
          kept = fileIds.length;
        }
      } catch {
        // Said below: the record itself is saved.
      }
      if (kept < files.length)
        toaster.show({ type: 'error', title: failed(files.length - kept) });
      onDone();
    })();
  }, [
    api,
    body,
    failed,
    files,
    items,
    onDone,
    onKept,
    recordId,
    submission,
    toaster,
    type,
  ]);
  return (
    <p
      role='status'
      className='flex items-center gap-2 py-6 text-sm text-muted-foreground'
    >
      <Spinner />
      {sending}
    </p>
  );
}

/** The button that asks for files; each file once. */
export function AddFiles({
  busy,
  held = [],
  onFiles,
}: {
  readonly busy: boolean;
  readonly held?: readonly File[];
  readonly onFiles: (files: readonly File[]) => void;
}): ReactElement {
  const { t } = useTranslation();
  const picker = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={picker}
        type='file'
        accept={FILE_ACCEPT}
        multiple
        hidden
        onChange={(event) => {
          const added = [...(event.target.files ?? [])];
          event.target.value = '';
          if (added.length)
            onFiles(
              [
                ...new Map(
                  [...held, ...added].map((file) => [fileKey(file), file]),
                ).values(),
              ].slice(0, MAX_ITEMS),
            );
        }}
      />
      <Button
        type='button'
        variant='outline'
        className='self-start pointer-coarse:min-h-11'
        disabled={busy || held.length >= MAX_ITEMS}
        onClick={() => picker.current?.click()}
      >
        <Paperclip aria-hidden />
        {t('dtvFiles.add')}
      </Button>
    </>
  );
}
