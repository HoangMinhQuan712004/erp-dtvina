import { useEverOpen } from '#hooks/use-ever-open';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { useTranslation } from '@nocobase/i18n/client';
import { XIcon } from 'lucide-react';
import {
  useCallback,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '#components/ui/dialog';

import { OverlayCloseContext } from './overlay-context.js';

export interface FormDrawerProps {
  readonly open: boolean;
  /** Called when the drawer should go away: after Huỷ, Esc, ×, the backdrop, and a confirmed discard. */
  readonly onClose: () => void;
  /** One line; it is the drawer's accessible name. */
  readonly title: ReactNode;
  /** A `DrawerActions`. */
  readonly footer: ReactNode;
  readonly children?: ReactNode;
  /** Unsaved input: closing then asks "Bỏ thay đổi?" first. */
  readonly dirty?: boolean;
  /** While true nothing closes the drawer. */
  readonly busy?: boolean;
}

/**
 * The same frame as a route's drawer (`RouteDrawer`, docs/design/lam-lai-5-module.md, "Phần chung") for a form the page
 * opens with its own state: a head of one row (the title on one line, the close button at the right), a body that alone
 * scrolls, and a foot with "Huỷ" and the primary button on the right at every width. On a phone it fills the width.
 * Esc, ×, the backdrop and Huỷ all ask first while `dirty`, and none works while `busy`.
 */
export function FormDrawer({
  open,
  onClose,
  title,
  footer,
  children,
  dirty = false,
  busy = false,
}: FormDrawerProps): ReactElement {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const askBuilt = useEverOpen(asking);
  const requestClose = useCallback(() => {
    if (busy) return;
    if (dirty) setAsking(true);
    else onClose();
  }, [busy, dirty, onClose]);
  const value = useMemo(() => ({ requestClose }), [requestClose]);
  return (
    <OverlayCloseContext.Provider value={value}>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) requestClose();
        }}
      >
        <DialogPortal>
          <DialogOverlay forceRender />
          <DialogPrimitive.Popup
            data-slot='form-drawer'
            data-presentation='drawer'
            className='fixed inset-y-0 right-0 z-50 flex h-full w-full max-w-full flex-col bg-popover text-sm text-popover-foreground shadow-lg outline-none sm:max-w-xl'
          >
            <header className='shrink-0 py-4 pr-14 pl-4'>
              <DialogTitle className='truncate text-16!'>{title}</DialogTitle>
            </header>
            <div
              data-slot='form-drawer-body'
              className='min-h-0 flex-1 overflow-y-auto px-4 pb-4'
            >
              {children}
            </div>
            <footer
              data-slot='form-drawer-footer'
              className='shrink-0 border-t bg-muted/30 px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]'
            >
              {footer}
            </footer>
            <DialogClose
              render={
                <Button
                  variant='ghost'
                  size='icon-sm'
                  className='absolute top-3 right-4 pointer-coarse:size-11'
                />
              }
              onClick={(event) => {
                event.preventDefault();
                requestClose();
              }}
            >
              <XIcon />
              <span className='sr-only'>{t('actions.close')}</span>
            </DialogClose>
          </DialogPrimitive.Popup>
        </DialogPortal>
      </Dialog>
      {askBuilt ? (
        <AlertDialog open={asking} onOpenChange={setAsking}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {t('routeOverlay.discardTitle')}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {t('routeOverlay.discardDescription')}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>
                {t('routeOverlay.keepEditing')}
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  setAsking(false);
                  onClose();
                }}
              >
                {t('routeOverlay.discard')}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </OverlayCloseContext.Provider>
  );
}
