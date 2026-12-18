import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

/**
 * A field few orders fill (mock "Đơn mua nháp", group "Khác"): the label on the left; on the right a dashed box that only
 * says what goes there, or the value once there is one. A press puts the input in its place.
 */
export function OptionalRow({
  name,
  label,
  hint,
  value,
  error,
  control,
  opened = false,
}: {
  readonly name: string;
  readonly label: string;
  readonly hint: string;
  /** The value as it reads; empty while the field has none. */
  readonly value: string;
  readonly error?: string;
  readonly control: ReactNode;
  /** Draws the input at once. */
  readonly opened?: boolean;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const editing = open || opened || Boolean(error);
  return (
    <div
      data-slot='optional-field'
      data-doc-field={name}
      className='grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] items-center gap-x-2'
    >
      <span className='text-13 text-muted-foreground'>{label}</span>
      {editing ? (
        <div
          className='min-w-0'
          ref={(node) => {
            if (open)
              node
                ?.querySelector<HTMLElement>('textarea,input,button')
                ?.focus();
          }}
        >
          {control}
          {error ? (
            <p className='mt-1 text-12 text-destructive'>{error}</p>
          ) : null}
        </div>
      ) : (
        <button
          type='button'
          aria-label={label}
          className={cn(
            'ml-auto flex min-h-8 max-w-full items-center justify-end rounded-md text-right text-13 hover:bg-muted pointer-coarse:min-h-11 pointer-coarse:min-w-11',
            value
              ? 'font-medium'
              : 'border border-dashed px-1.5 text-muted-foreground',
          )}
          onClick={() => setOpen(true)}
        >
          <span className='min-w-0 truncate' title={value || hint}>
            {value || hint}
          </span>
        </button>
      )}
    </div>
  );
}
