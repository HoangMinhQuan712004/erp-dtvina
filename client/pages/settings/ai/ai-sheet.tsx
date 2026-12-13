import { useTranslation } from '@nocobase/i18n/client';
import { Maximize2Icon, Minimize2Icon, XIcon } from 'lucide-react';
import {
  createContext,
  useContext,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '#components/ui/sheet';

const ExpandContext = createContext<{
  readonly expanded: boolean;
  readonly toggle: () => void;
}>({ expanded: false, toggle: () => undefined });

/**
 * The AI drawers' one frame (docs/design/lam-lai-5-module.md, "Ngăn kéo"): the head is a single row with the title, the
 * expand button and the close button; the foot is "Huỷ" and the primary button on the same side at every width.
 * Application code of this area only; the shared drawer frame another session is building replaces it when it lands.
 */
export function AiSheet({
  open,
  onClose,
  testId,
  children,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly testId?: string;
  readonly children: ReactNode;
}): ReactElement {
  const [expanded, setExpanded] = useState(false);
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side='right'
        showCloseButton={false}
        data-testid={testId}
        className={cn(
          'w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:w-3/4',
          expanded
            ? 'data-[side=right]:sm:max-w-[min(960px,100vw)]'
            : 'data-[side=right]:sm:max-w-[560px]',
        )}
      >
        <ExpandContext.Provider
          value={{ expanded, toggle: () => setExpanded((value) => !value) }}
        >
          {children}
        </ExpandContext.Provider>
      </SheetContent>
    </Sheet>
  );
}

/** Head row, scrolling body and foot of one drawer. */
export function AiSheetFrame({
  title,
  onClose,
  footer,
  children,
}: {
  readonly title: ReactNode;
  readonly onClose: () => void;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { expanded, toggle } = useContext(ExpandContext);
  return (
    <>
      <div className='flex shrink-0 items-center gap-1 border-b px-4 py-2.5'>
        <SheetTitle className='min-w-0 flex-1 truncate text-[16px]'>
          {title}
        </SheetTitle>
        <Button
          variant='ghost'
          size='icon-sm'
          className='hidden sm:inline-flex'
          onClick={toggle}
          aria-label={t(expanded ? 'aiDesk.shrink' : 'aiDesk.expand')}
        >
          {expanded ? <Minimize2Icon /> : <Maximize2Icon />}
        </Button>
        <Button
          variant='ghost'
          size='icon-sm'
          onClick={onClose}
          aria-label={t('actions.close')}
        >
          <XIcon />
        </Button>
      </div>
      <div className='flex min-h-0 flex-1 flex-col'>{children}</div>
      {footer ? (
        <div className='flex shrink-0 flex-row justify-end gap-2 border-t p-4'>
          {footer}
        </div>
      ) : null}
    </>
  );
}
