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
  wrap = false,
  phoneField = false,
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
  /** A long value (an address) wraps onto lines instead of being cut at the end of the first. */
  readonly wrap?: boolean;
  /**
   * On a phone the row is a field like the other forms': label above, a box of the full column with a plain border (not dashed)
   * whose hint wraps instead of being cut (owner, iPhone, 2026-12-20: "Gõ tên đơn vị" cut at the right edge of the delivery note).
   */
  readonly phoneField?: boolean;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const editing = open || opened || Boolean(error);
  return (
    <div
      data-slot='optional-field'
      data-doc-field={name}
      className={cn(
        'grid grid-cols-[minmax(7rem,max-content)_minmax(0,1fr)] items-center gap-x-2',
        phoneField && 'max-sm:grid-cols-1 max-sm:gap-y-1',
      )}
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
          data-wrap-value={wrap && value ? '' : undefined}
          className={cn(
            'flex min-h-8 max-w-full items-center rounded-md text-13 hover:bg-muted pointer-coarse:min-h-11 pointer-coarse:min-w-11',
            // A long value wraps under its label, left aligned (rule 16); a short one sits at the right edge.
            wrap && value
              ? 'col-span-2 w-full justify-start text-left'
              : 'ml-auto justify-end text-right',
            value
              ? 'font-medium'
              : 'border border-dashed px-1.5 text-muted-foreground',
            phoneField &&
              'max-sm:ml-0 max-sm:min-h-11 max-sm:w-full max-sm:justify-start max-sm:border max-sm:border-solid max-sm:border-input max-sm:px-3 max-sm:text-left',
          )}
          onClick={() => setOpen(true)}
        >
          <span
            className={cn(
              'min-w-0',
              wrap && value ? 'break-words' : 'truncate',
              phoneField && 'max-sm:whitespace-normal max-sm:break-words',
            )}
            title={value || hint}
          >
            {value || hint}
          </span>
        </button>
      )}
    </div>
  );
}
