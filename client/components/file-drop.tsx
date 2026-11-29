import { FileSpreadsheet, UploadCloud } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

/**
 * Where a person picks one file: a dashed drop area that is also the button, the chosen file's name and size on it. The browser's
 * own file box ("Choose File / No file chosen") is in the browser's language, not the application's, and is never drawn (owner,
 * 2026-11-29: it read in English on a Vietnamese screen); the real `<input type=file>` stays in the page, `sr-only`, so a screen
 * reader and a test can still reach it.
 */
export function FileDrop({
  id,
  accept,
  file,
  onChange,
  prompt,
  replace,
  disabled = false,
}: {
  readonly id: string;
  readonly accept?: string;
  readonly file: File | undefined;
  readonly onChange: (file: File | undefined) => void;
  /** The words when no file is chosen ("Chọn tệp hoặc kéo thả vào đây"). */
  readonly prompt: string;
  /** The words under a chosen file ("Chọn tệp khác"). */
  readonly replace: string;
  readonly disabled?: boolean;
}): ReactElement {
  const [dragging, setDragging] = useState(false);
  const size = file ? sizeText(file.size) : '';
  return (
    <label
      htmlFor={id}
      data-slot='file-drop'
      data-dragging={dragging || undefined}
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const dropped = event.dataTransfer.files[0];
        if (dropped && !disabled) onChange(dropped);
      }}
      className={cn(
        'flex min-h-16 cursor-pointer items-center gap-3 rounded-lg border border-dashed border-input bg-card px-4 py-3 text-sm transition-colors focus-within:ring-2 focus-within:ring-ring',
        dragging && 'border-primary bg-accent',
        disabled && 'pointer-events-none opacity-70',
      )}
    >
      {file ? (
        <FileSpreadsheet
          className='size-6 shrink-0 text-muted-foreground'
          aria-hidden
        />
      ) : (
        <UploadCloud
          className='size-6 shrink-0 text-muted-foreground'
          aria-hidden
        />
      )}
      <span className='flex min-w-0 flex-1 flex-col'>
        {file ? (
          <>
            <span className='font-medium break-all'>{file.name}</span>
            <span className='text-xs text-muted-foreground tabular-nums'>
              {size}
            </span>
          </>
        ) : (
          <span className='text-muted-foreground'>{prompt}</span>
        )}
      </span>
      {file ? (
        <span className='shrink-0 text-xs font-medium text-primary'>
          {replace}
        </span>
      ) : null}
      <input
        id={id}
        type='file'
        accept={accept}
        className='sr-only'
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.files?.[0]);
          // The same file picked twice still raises a change.
          event.target.value = '';
        }}
      />
    </label>
  );
}

/** A file size as people read it: bytes below 1 KB, then KB and MB with one decimal. */
function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
