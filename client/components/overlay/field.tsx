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
 * How many parts of a four-part row a field takes (docs/design/accounting-ui.md, "Lưới bốn phần"). The row is measured in its
 * own `@container/overlay`, not the screen: from 36rem there are four parts; narrower, two (a one-part field takes half, the
 * rest the whole row). The grid itself is `FIELD_GRID`.
 */
export type FieldSpan = 1 | 2 | 3 | 4;

// eslint-disable-next-line react-refresh/only-export-components -- class tables shared by every form built on the grid
export const FIELD_SPAN: Record<FieldSpan, string> = {
  1: 'col-span-1',
  2: 'col-span-2',
  3: 'col-span-2 @min-[36rem]/overlay:col-span-3',
  4: 'col-span-2 @min-[36rem]/overlay:col-span-4',
};

/** The grid a form's fields sit in: two columns, four from 36rem of the form's own width (`@container/overlay` above it). */
// eslint-disable-next-line react-refresh/only-export-components -- class tables shared by every form built on the grid
export const FIELD_GRID =
  'grid grid-cols-2 items-start gap-x-4 gap-y-4 @min-[36rem]/overlay:grid-cols-4';

/**
 * A labelled field of an identity dialog. `required` puts a small red star after the label; `optional` writes "không bắt
 * buộc" in small muted text on the label's own line, and only while `markOptional` is on (the default, which the identity
 * dialogs of Users and Roles keep: most of their fields are required, so the exception says so). A catalog form turns it off:
 * most of its fields are optional, so the star marks the exception and no label carries words (owner rule, "Làm lại 2"). The
 * words never make the label taller, so two fields in a row keep their inputs at one height. Under the input there is the
 * error, or else the hint, one line. The input carries its own `id`, `aria-invalid` and `aria-describedby` (`${id}-error`,
 * `${id}-hint`). `span` is the field's share of a `FIELD_GRID` row.
 */
export function FormField({
  id,
  label,
  optional = false,
  markOptional = true,
  labelHidden = false,
  required = false,
  span,
  fieldName,
  hint,
  error,
  children,
  className,
}: {
  readonly id: string;
  readonly label: ReactNode;
  readonly optional?: boolean;
  /** Whether `optional` writes its words (default). Off, an optional field says nothing. */
  readonly markOptional?: boolean;
  /** The label is read by assistive technology and not drawn: a group title above the field already says it. */
  readonly labelHidden?: boolean;
  /** A red star after the label. */
  readonly required?: boolean;
  readonly span?: FieldSpan;
  /** Written as `data-field`, which tests and focus helpers look for. */
  readonly fieldName?: string;
  readonly hint?: ReactNode;
  readonly error?: ReactNode;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      data-slot='form-field'
      data-field={fieldName}
      className={cn(
        'flex min-w-0 flex-col gap-1.5',
        span && FIELD_SPAN[span],
        className,
      )}
    >
      <Label
        htmlFor={id}
        className={cn('text-[13px] leading-5', labelHidden && 'sr-only')}
      >
        {label}
        {required ? (
          <span
            data-slot='form-required'
            title={t('doc.required')}
            className='font-semibold text-destructive'
          >
            <span aria-hidden>*</span>
            <span className='sr-only'>{t('doc.required')}</span>
          </span>
        ) : null}
        {optional && markOptional ? (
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
