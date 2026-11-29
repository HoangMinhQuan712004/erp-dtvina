import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDown } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#components/ui/collapsible';

/**
 * A group of fields used less often: a card framed on all four sides with its title at the left and, while closed, one
 * line of what it holds at the right ("Phải thu 131, Trung tâm chi phí Chính"). Open at the start when it has a value, or
 * a required field still empty, or an error (`defaultOpen`); `forceOpen` opens it for an error that arrives later.
 *
 * Reading (`view`) has no fold at all: a group with nothing is not drawn, a group with content is open, without a button.
 */
export function DocFold({
  title,
  summary,
  defaultOpen = false,
  forceOpen = false,
  view = false,
  empty = false,
  children,
  className,
}: {
  readonly title: ReactNode;
  readonly summary?: ReactNode;
  readonly defaultOpen?: boolean;
  readonly forceOpen?: boolean;
  readonly view?: boolean;
  /** In view: nothing to show, so the group is left out. */
  readonly empty?: boolean;
  readonly children: ReactNode;
  readonly className?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const [chosen, setChosen] = useState<boolean | null>(null);
  if (view) {
    if (empty) return null;
    return (
      <section
        data-slot='doc-fold'
        data-view
        className={cn('grid gap-2.5', className)}
      >
        <h3 className='text-sm font-semibold'>{title}</h3>
        {children}
      </section>
    );
  }
  const open = forceOpen || (chosen ?? defaultOpen);
  const name = typeof title === 'string' ? title : '';
  return (
    <Collapsible
      open={open}
      onOpenChange={setChosen}
      data-slot='doc-fold'
      className={cn('rounded-xl border bg-card', className)}
    >
      <CollapsibleTrigger
        aria-label={
          name
            ? t(open ? 'doc.fold.close' : 'doc.fold.open', { title: name })
            : undefined
        }
        className='flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&[data-panel-open]>svg]:rotate-180'
      >
        <span className='text-sm font-semibold'>{title}</span>
        {!open && summary ? (
          <span className='ml-auto min-w-0 text-right text-[12.5px] leading-4 text-muted-foreground line-clamp-2 break-words'>
            {summary}
          </span>
        ) : (
          <span className='ml-auto' />
        )}
        <ChevronDown
          aria-hidden
          className='size-4 shrink-0 text-muted-foreground transition-transform'
        />
      </CollapsibleTrigger>
      <CollapsibleContent className='border-t px-4 py-4'>
        {children}
      </CollapsibleContent>
    </Collapsible>
  );
}
