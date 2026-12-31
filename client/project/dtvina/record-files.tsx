import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useEffect, useRef, type ReactElement } from 'react';

import { useCommentUploads } from '#components/record-page/comment-upload';
import { recordPath } from '#components/record-page/model';
import { Spinner } from '#components/ui/spinner';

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
