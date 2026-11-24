import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { Label } from '#components/ui/label';

/** One line under a field that says what is allowed. Wire it with `aria-describedby={`${id}-hint`}`. */
export function FieldHint({
  id,
  children,
  className,
}: {
  readonly id?: string;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <p
      id={id}
      data-slot='field-hint'
      className={cn('text-xs leading-4 text-muted-foreground', className)}
    >
      {children}
    </p>
  );
}

/**
 * The error under a field: a round icon and red text that says how to fix it or who holds the value (docs/design/
 * dialogs.md, "Lỗi"). `data-feedback-field-error` is what `FeedbackForm` looks for when it moves focus to the first error.
 */
export function FieldError({
  id,
  children,
  className,
}: {
  readonly id?: string;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  return (
    <p
      id={id}
      role='alert'
      data-feedback-field-error
      data-slot='field-error'
      className={cn(
        'flex items-start gap-1.5 text-xs leading-4 text-destructive',
        className,
      )}
    >
      <CircleAlert aria-hidden className='mt-px size-3.5 shrink-0' />
      <span className='min-w-0'>{children}</span>
    </p>
  );
}

/**
 * A labelled field of an identity dialog. Most fields are required, so the exception says so: `optional` writes
 * "không bắt buộc" in small muted text on the label's own line, with no frame, so it never makes the label taller and
 * two fields in a row keep their inputs at one height; there is no `*`. Under the input there is the error, or else
 * the hint, one line. The input carries its own `id`, `aria-invalid` and `aria-describedby` (`${id}-error`, `${id}-hint`).
 */
export function FormField({
  id,
  label,
  optional = false,
  hint,
  error,
  children,
  className,
}: {
  readonly id: string;
  readonly label: ReactNode;
  readonly optional?: boolean;
  readonly hint?: ReactNode;
  readonly error?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-slot='form-field'
      className={cn('flex min-w-0 flex-col gap-1.5', className)}
    >
      <Label htmlFor={id} className='text-[13px] leading-5'>
        {label}
        {optional ? (
          <span className='text-xs font-normal text-muted-foreground'>
            {t('overlay.optional')}
          </span>
        ) : null}
      </Label>
      {children}
      {error ? (
        <FieldError id={`${id}-error`}>{error}</FieldError>
      ) : hint ? (
        <FieldHint id={`${id}-hint`}>{hint}</FieldHint>
      ) : null}
    </div>
  );
}
