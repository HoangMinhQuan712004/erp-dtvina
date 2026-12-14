import { AlertTriangle } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

/**
 * The one suggestion a Lượt chạy or Uỷ quyền page may show (docs/design/luong-duyet-dag.md, 5.8, principle 19): a
 * single line of words and one button, in the warning colours of the users page's hint. Never two on a page.
 */
export function HintBar({
  children,
  action,
  label,
}: {
  readonly children: ReactNode;
  readonly action?: ReactNode;
  readonly label: string;
}): ReactElement {
  return (
    <section
      aria-label={label}
      data-slot='process-hint'
      className='flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-(--status-warning)/30 bg-(--status-warning-background) px-3 py-2'
    >
      <AlertTriangle
        aria-hidden
        className='size-4 shrink-0 text-(--status-warning)'
      />
      <p className='min-w-0 flex-1 basis-60 text-14'>{children}</p>
      {action ? (
        <div className='flex shrink-0 items-center gap-2'>{action}</div>
      ) : null}
    </section>
  );
}
