import type { ReactElement } from 'react';

/** The progress of an order: a thin bar in the primary colour (the colours of a status are for words, not for a bar). */
export function ProgressBar({
  value,
  label,
  className,
}: {
  readonly value: number;
  readonly label: string;
  readonly className?: string;
}): ReactElement {
  const shown = Math.min(100, Math.max(0, value));
  return (
    <div
      className={`h-1.5 w-full overflow-hidden rounded-full bg-muted ${className ?? ''}`}
      role='progressbar'
      aria-label={label}
      aria-valuenow={Math.round(shown)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        className={`h-full rounded-full ${shown >= 100 ? 'bg-(--status-success)' : 'bg-amber-500'}`}
        style={{ width: `${shown}%` }}
      />
    </div>
  );
}
