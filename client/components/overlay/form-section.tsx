import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

export interface FormSectionProps {
  /** 13px bold. A group of one field has none (docs/design/dialogs.md, "Thẳng hàng"). */
  readonly title?: ReactNode;
  /** One muted sentence: why the group exists, and the rule that does not fit under each field. */
  readonly description?: ReactNode;
  /** Two fields share a row only from a 480px body and only when both are short (both without a hint, or both with exactly one line). */
  readonly columns?: 1 | 2;
  readonly children?: ReactNode;
  readonly className?: string;
}

/**
 * A titled group of fields in an identity dialog's body: no frame, a hairline above every group but the first (drawn by
 * `OverlayBody`). Two columns collapse to one when the body is narrower than 480px, which is a `sm` dialog or a phone;
 * the columns are measured in the dialog, not the screen.
 */
export function FormSection({
  title,
  description,
  columns = 1,
  children,
  className,
}: FormSectionProps): ReactElement {
  return (
    <section
      data-slot='form-section'
      className={cn('flex flex-col gap-3', className)}
    >
      {title || description ? (
        <div className='flex flex-col gap-0.5'>
          {title ? (
            <h3 className='text-[13px] leading-5 font-semibold'>{title}</h3>
          ) : null}
          {description ? (
            <p className='text-[12.5px] leading-[1.45] text-muted-foreground'>
              {description}
            </p>
          ) : null}
        </div>
      ) : null}
      <div
        data-slot='form-section-fields'
        className={cn(
          columns === 2
            ? 'grid items-start gap-4 @[30rem]/overlay:grid-cols-2'
            : 'flex flex-col gap-4',
        )}
      >
        {children}
      </div>
    </section>
  );
}
