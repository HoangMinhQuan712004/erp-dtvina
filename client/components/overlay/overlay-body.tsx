import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

/**
 * The scrolling body of an identity dialog. It shares the dialog's left edge with the header and footer
 * (`--overlay-pad`, 16px on a phone) and is a container, so `FormSection` lays out its columns by the dialog's width.
 * Sections are divided by one hairline, never framed.
 */
export function OverlayBody({
  children,
  className,
  ...props
}: {
  readonly children?: ReactNode;
  readonly className?: string;
} & Omit<React.ComponentProps<'div'>, 'children' | 'className'>): ReactElement {
  return (
    <div
      data-slot='overlay-body'
      className={cn(
        '@container/overlay relative flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-5 sm:px-(--overlay-pad)',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
