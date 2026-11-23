import { useTranslation } from '@nocobase/i18n/client';
import { X } from 'lucide-react';
import { useEffect, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#components/ui/sheet';

import { useListDetail } from './layout.js';

/**
 * The detail of one child row, such as a module of a role (mục 4, `DetailDrawer`). From 1024px it is a pane of 352px
 * on the right of the tab, beside the content, with ✕; from 768px to 1023px a 400px pane over the content; under 768px
 * a bottom sheet. Esc closes it. Place it as the last child of a row (`flex`) that holds the tab's content.
 */
export function DetailDrawer({
  open,
  title,
  description,
  onClose,
  children,
}: {
  readonly open: boolean;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly onClose: () => void;
  readonly children: ReactNode;
}): ReactElement | null {
  const { t } = useTranslation();
  const { width } = useListDetail();
  const inline = width === 'wide';

  useEffect(() => {
    if (!open || !inline) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, inline, onClose]);

  if (inline)
    return open ? (
      <aside
        data-slot='detail-drawer'
        aria-label={typeof title === 'string' ? title : undefined}
        className='flex w-88 shrink-0 flex-col border-l bg-background'
      >
        <div className='flex shrink-0 items-start gap-2 border-b px-4 py-3'>
          <div className='flex min-w-0 flex-1 flex-col gap-0.5'>
            <h3 className='text-sm font-semibold break-words'>{title}</h3>
            {description ? (
              <p className='text-xs text-muted-foreground'>{description}</p>
            ) : null}
          </div>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={t('actions.close')}
            title={t('actions.close')}
            onClick={onClose}
          >
            <X />
          </Button>
        </div>
        <div className='min-h-0 flex-1 overflow-y-auto p-4'>{children}</div>
      </aside>
    ) : null;

  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        data-slot='detail-drawer'
        side={width === 'phone' ? 'bottom' : 'right'}
        className={cn(
          'gap-0 p-0',
          width === 'phone'
            ? 'max-h-[85dvh] rounded-t-xl pb-[env(safe-area-inset-bottom)]'
            : 'w-100 max-w-[90vw] sm:max-w-100',
        )}
      >
        <SheetHeader className='border-b py-3 pr-14'>
          <SheetTitle>{title}</SheetTitle>
          {description ? (
            <SheetDescription>{description}</SheetDescription>
          ) : null}
        </SheetHeader>
        <div className='min-h-0 flex-1 overflow-y-auto p-4'>{children}</div>
      </SheetContent>
    </Sheet>
  );
}
