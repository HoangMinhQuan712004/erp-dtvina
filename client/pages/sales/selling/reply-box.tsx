import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Paperclip, Send, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

import { QUOTATION_KEY } from './config.js';
import { refusalText } from './refusal-text.js';

const FILE_BYTES = 10 * 1024 * 1024;
const ALL_BYTES = 20 * 1024 * 1024;

export interface PendingReply {
  readonly text: string;
  readonly files: number;
}

/** The unsent answer of one quotation on this device: the same in Hộp thư, on the quotation and in another tab. */
const draftKey = (viewer: string, quotationId: string): string =>
  `erp2.mailReply.${viewer}.${quotationId}`;

function readDraft(key: string): string {
  try {
    return localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function writeDraft(key: string, text: string): void {
  try {
    if (text) localStorage.setItem(key, text);
    else localStorage.removeItem(key);
  } catch {
    // A browser that keeps nothing still sends.
  }
}

/**
 * The box under a conversation: words, files and "Gửi trả lời". The words are kept on the device as they are typed, so
 * closing needs no question.
 */
export default function ReplyBox({
  quotationId,
  viewer,
  name,
  restore,
  onPending,
  onSent,
}: {
  readonly quotationId: string;
  readonly viewer: string;
  /** Who is written to, in the box while it is empty. */
  readonly name: string;
  /** "Gửi lại" of an answer that did not arrive: its words come back here. */
  readonly restore: { readonly at: number; readonly text: string } | null;
  readonly onPending: (pending: PendingReply | null) => void;
  readonly onSent: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  const word = (key: string, options?: Record<string, unknown>): string =>
    t(`sales.screens.quotation.chat.${key}`, options);
  const storage = draftKey(viewer, quotationId);
  const [text, setText] = useState(() => readDraft(storage));
  const [files, setFiles] = useState<readonly File[]>([]);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);

  const change = (value: string): void => {
    setText(value);
    writeDraft(storage, value);
  };
  useEffect(() => {
    const listen = (event: StorageEvent): void => {
      if (event.key === storage) setText(event.newValue ?? '');
    };
    window.addEventListener('storage', listen);
    return () => window.removeEventListener('storage', listen);
  }, [storage]);
  const [restored, setRestored] = useState(restore?.at);
  if (restore && restore.at !== restored) {
    setRestored(restore.at);
    setText(restore.text);
    writeDraft(storage, restore.text);
  }
  useEffect(() => {
    if (restore) input.current?.focus();
  }, [restore]);

  const add = (more: readonly File[]): void => {
    if (!more.length) return;
    const next = [...files, ...more].slice(0, 10);
    if (
      next.some((file) => file.size > FILE_BYTES) ||
      next.reduce((sum, file) => sum + file.size, 0) > ALL_BYTES
    ) {
      setFailure(word('tooLarge'));
      return;
    }
    setFailure(undefined);
    setFiles(next);
  };

  const send = async (): Promise<void> => {
    const written = text.trim();
    if (!written || busy) return;
    const path = `sales/quotations/${encodeURIComponent(quotationId)}/reply`;
    setBusy(true);
    setFailure(undefined);
    onPending({ text: written, files: files.length });
    setText('');
    const back = (message: string): void => {
      setText(written);
      setFailure(message);
      onPending(null);
      setBusy(false);
    };
    try {
      const sent = await submission.run(
        {
          path,
          text: written,
          files: files.map((file) => [file.name, file.size]),
        },
        (key, signal) => {
          const body = new FormData();
          body.append('text', written);
          for (const file of files) body.append('files', file, file.name);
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
      if (!sent) {
        back(word('failed'));
        return;
      }
    } catch (error) {
      settleSubmission(submission, error);
      back(refusalText(error, t, word('failed')));
      return;
    }
    writeDraft(storage, '');
    setFiles([]);
    setBusy(false);
    announceDataChange({ scopes: [`documents/${QUOTATION_KEY}`] });
    onSent();
  };

  return (
    <div
      data-slot='reply-box'
      className='shrink-0'
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        add([...event.dataTransfer.files]);
      }}
    >
      {failure ? (
        <p role='alert' className='mb-1.5 text-13 text-destructive'>
          {failure}
        </p>
      ) : null}
      <div
        className={cn(
          'rounded-xl border bg-card focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30',
          dragging && 'border-primary bg-primary/8',
        )}
      >
        <textarea
          ref={input}
          rows={2}
          value={text}
          maxLength={20_000}
          aria-label={word('placeholder', { name })}
          placeholder={word('placeholder', { name })}
          className='block field-sizing-content max-h-[9.5rem] min-h-[3.25rem] w-full resize-none bg-transparent px-3.5 pt-2.5 pb-1 text-[15px] leading-6 outline-none placeholder:text-muted-foreground'
          onChange={(event) => change(event.target.value)}
          onKeyDown={(event) => {
            if (
              event.key === 'Enter' &&
              (event.ctrlKey || event.metaKey) &&
              !event.nativeEvent.isComposing
            ) {
              event.preventDefault();
              void send();
            }
          }}
          onPaste={(event) => {
            const pasted = [...event.clipboardData.files];
            if (!pasted.length) return;
            event.preventDefault();
            add(pasted);
          }}
        />
        {files.length ? (
          <ul className='flex flex-wrap gap-1.5 px-3 pt-1'>
            {files.map((file, index) => (
              <li
                key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
                className='flex min-h-8 items-center gap-1.5 rounded-lg border pr-1 pl-2.5 text-13'
              >
                <Paperclip aria-hidden className='size-3.5 shrink-0' />
                <span className='max-w-48 truncate'>{file.name}</span>
                <button
                  type='button'
                  className='flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted pointer-coarse:size-9'
                  aria-label={word('remove', { name: file.name })}
                  disabled={busy}
                  onClick={() =>
                    setFiles((held) => held.filter((_, at) => at !== index))
                  }
                >
                  <X aria-hidden className='size-3.5' />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className='flex items-center gap-2 px-2 pt-1 pb-2'>
          <Button
            type='button'
            variant='ghost'
            size='icon'
            className='text-muted-foreground pointer-coarse:size-11'
            aria-label={word('attach')}
            title={word('attach')}
            onClick={() => picker.current?.click()}
          >
            <Paperclip />
          </Button>
          <input
            ref={picker}
            type='file'
            multiple
            hidden
            onChange={(event) => {
              add([...(event.target.files ?? [])]);
              event.target.value = '';
            }}
          />
          <span className='flex-1' />
          <Button
            type='button'
            className='h-[38px] px-4 disabled:!bg-primary disabled:!text-primary-foreground disabled:!opacity-50 pointer-coarse:h-11'
            disabled={!text.trim() || busy}
            onClick={() => void send()}
          >
            <Send data-icon='inline-start' />
            {word('send')}
          </Button>
        </div>
      </div>
    </div>
  );
}
