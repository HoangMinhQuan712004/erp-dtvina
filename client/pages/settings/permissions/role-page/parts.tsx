import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

export function Card({
  title,
  hint,
  action,
  children,
  className,
}: {
  readonly title: string;
  readonly hint?: ReactNode;
  readonly action?: ReactNode;
  readonly children?: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <section
      className={cn(
        'grid content-start gap-3 rounded-xl border bg-card p-4',
        className,
      )}
    >
      <header className='flex flex-wrap items-baseline justify-between gap-2'>
        <h2 className='text-16 font-semibold'>
          {title}
          {hint ? (
            <span className='ml-2 text-13 font-normal text-muted-foreground'>
              {hint}
            </span>
          ) : null}
        </h2>
        {action}
      </header>
      {children}
    </section>
  );
}

/** One of a few words, side by side. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onPick,
  disabled,
}: {
  readonly label: string;
  readonly value: T | null;
  readonly options: readonly { readonly value: T; readonly title: string }[];
  readonly onPick: (value: T) => void;
  readonly disabled?: boolean;
}): ReactElement {
  return (
    <span
      role='radiogroup'
      aria-label={label}
      className='flex max-w-full flex-wrap gap-0.5 rounded-lg bg-muted p-1'
    >
      {options.map((option) => (
        <button
          key={option.value}
          type='button'
          role='radio'
          aria-checked={value === option.value}
          disabled={disabled}
          onClick={() => onPick(option.value)}
          className={cn(
            'min-h-9 rounded-md px-3 text-13 font-semibold pointer-coarse:min-h-11',
            value === option.value
              ? 'border bg-card text-primary shadow-sm'
              : 'text-muted-foreground',
          )}
        >
          {option.title}
        </button>
      ))}
    </span>
  );
}
