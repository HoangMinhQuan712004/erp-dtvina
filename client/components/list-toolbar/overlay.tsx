import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#components/ui/sheet';

import { usePhone } from './use-phone.js';

/**
 * The menu or form that hangs from a toolbar button (docs/design/accounting-ui.md, "Popover và hộp"): a popover under the
 * button from a tablet up, a sheet rising from the bottom on a phone, with the same content. One at a time, `Esc`
 * closes it and the focus goes back to the button.
 */
export function ToolbarOverlay({
  trigger,
  open,
  onOpenChange,
  title,
  children,
  width = 'w-[min(18rem,calc(100vw-1rem))]',
  align = 'start',
  contentProps,
}: {
  /** The button that opens it. */
  readonly trigger: ReactElement;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** The accessible name of the overlay, and the title of the phone's sheet. */
  readonly title: string;
  readonly children: ReactNode;
  readonly width?: string;
  readonly align?: 'start' | 'center' | 'end';
  readonly contentProps?: Record<string, unknown>;
}): ReactElement {
  const phone = usePhone();
  // A trigger that is not a button (the hidden span of a toolbar opened from its "⋯" menu) makes Base UI warn that it
  // "expected a native button"; saying so silences it. A component trigger (our Button) renders a real button.
  const nativeButton = typeof trigger.type !== 'string' || trigger.type === 'button';
  if (phone)
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetTrigger render={trigger} nativeButton={nativeButton} />
        <SheetContent
          side='bottom'
          aria-label={title}
          data-slot='toolbar-sheet'
          className='max-h-[85dvh] gap-0 overflow-hidden rounded-t-xl p-0'
          {...contentProps}
        >
          <SheetHeader className='border-b border-border px-4 py-3'>
            <SheetTitle className='text-base'>{title}</SheetTitle>
          </SheetHeader>
          <div className='min-h-0 flex-1 overflow-y-auto'>{children}</div>
        </SheetContent>
      </Sheet>
    );
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger render={trigger} nativeButton={nativeButton} />
      <PopoverContent
        align={align}
        aria-label={title}
        data-slot='toolbar-popover'
        className={cn(
          'max-h-[min(40rem,var(--available-height))] gap-0 overflow-hidden p-0',
          width,
        )}
        {...contentProps}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
