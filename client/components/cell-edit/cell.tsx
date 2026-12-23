import { ChevronDownIcon } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { useMediaQuery } from '#components/list-detail';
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

/**
 * A cell that is changed where it stands: a click opens its choices right under it (a sheet from the bottom on a
 * phone), and a changed cell turns yellow until Lưu. Without the permission it is plain text: no arrow, no click.
 */
export function EditCell({
  label,
  changed = false,
  readOnly = false,
  content,
  children,
  className,
  popupClassName,
}: {
  /** What is being picked, such as "Trưởng phòng Kho": the cell's accessible name and the sheet's title. */
  readonly label: string;
  readonly changed?: boolean;
  readonly readOnly?: boolean;
  readonly content: ReactNode;
  /** The choices; `close` shuts the popup after a single pick. */
  readonly children: (close: () => void) => ReactNode;
  readonly className?: string;
  readonly popupClassName?: string;
}): ReactElement {
  const [open, setOpen] = useState(false);
  const phone = useMediaQuery('(max-width: 767px)');
  const box = cn(
    'flex min-h-11 w-full min-w-0 items-center gap-2 rounded-lg px-2 py-1 text-left text-sm',
    className,
  );
  if (readOnly) return <div className={box}>{content}</div>;
  const trigger = cn(
    box,
    'cursor-pointer outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring data-popup-open:ring-2 data-popup-open:ring-primary',
    changed && 'bg-(--status-warning-background) hover:bg-(--status-warning-background)',
  );
  const inner = (
    <>
      <span className='flex min-w-0 flex-1 items-center gap-2'>{content}</span>
      <ChevronDownIcon
        aria-hidden
        className='size-4 shrink-0 text-muted-foreground/60'
      />
    </>
  );
  const close = () => setOpen(false);
  if (phone)
    return (
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger
          aria-label={label}
          className={trigger}
          data-changed={changed || undefined}
        >
          {inner}
        </SheetTrigger>
        <SheetContent
          side='bottom'
          className='max-h-[85dvh] gap-0 overflow-y-auto rounded-t-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]'
        >
          <SheetHeader>
            <SheetTitle>{label}</SheetTitle>
          </SheetHeader>
          <div className='px-2'>{open ? children(close) : null}</div>
        </SheetContent>
      </Sheet>
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={label}
        className={trigger}
        data-changed={changed || undefined}
      >
        {inner}
      </PopoverTrigger>
      <PopoverContent
        align='start'
        className={cn(
          'max-h-[min(28rem,var(--available-height))] w-80 gap-0 overflow-y-auto p-1.5',
          popupClassName,
        )}
      >
        {open ? children(close) : null}
      </PopoverContent>
    </Popover>
  );
}
