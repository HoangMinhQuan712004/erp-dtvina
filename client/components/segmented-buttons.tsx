import { useId, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

export interface SegmentedOption<V extends string> {
  readonly value: V;
  readonly label: ReactNode;
  /** This choice alone cannot be taken (the others can). */
  readonly disabled?: boolean;
}

/**
 * Two to four short choices as joined buttons side by side, one selected (docs/design/lam-lai-5-module.md, "Phần
 * chung": never a pill; more than four, or long words, is a select). The group's outer corners take `--radius-control`
 * like every control (owner order 2026-11-21; owner defect 2026-12-12: the square-cornered first version looked
 * sharp), the joins between buttons stay straight. A radio group underneath, so arrows move between the buttons; each
 * is at least 44px tall on a touch screen. Sized by its words, the chosen one a tinted fill with a primary border,
 * never a solid block.
 */
export function SegmentedButtons<V extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  disabled,
  className,
}: {
  readonly value: V;
  readonly options: readonly SegmentedOption<V>[];
  readonly onChange: (value: V) => void;
  readonly ariaLabel: string;
  readonly disabled?: boolean;
  readonly className?: string;
}): ReactElement {
  const name = useId();
  return (
    <div
      role='radiogroup'
      aria-label={ariaLabel}
      data-slot='segmented-buttons'
      className={cn('inline-flex max-w-full', className)}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <label
            key={option.value}
            className={cn(
              'relative flex min-h-9 min-w-0 cursor-pointer items-center justify-center rounded-none border bg-background first:rounded-l-[var(--radius-control)] last:rounded-r-[var(--radius-control)] px-3 py-1.5 text-center text-sm font-medium break-words transition-colors pointer-coarse:min-h-11',
              index > 0 && '-ml-px',
              selected
                ? 'z-10 border-primary bg-primary/10 text-primary'
                : 'text-foreground hover:bg-hover',
              (disabled || option.disabled) && 'cursor-not-allowed opacity-60',
              'has-[:focus-visible]:z-20 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring',
            )}
          >
            <input
              type='radio'
              name={name}
              value={option.value}
              checked={selected}
              disabled={disabled || option.disabled}
              onChange={() => onChange(option.value)}
              className='sr-only'
            />
            {option.label}
          </label>
        );
      })}
    </div>
  );
}
