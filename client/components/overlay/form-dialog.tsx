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
import { cn } from 'cn';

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
} from '#components/ui/dialog';

import {
  IDENTITY_PANEL,
  OVERLAY_SIZE,
  OverlayCloseContext,
  type OverlaySize,
} from './overlay-context.js';
import { OverlayBody } from './overlay-body.js';

export interface FormDialogProps {
  readonly open: boolean;
  /** Called when the dialog should go away: after Cancel, Esc, ×, the backdrop, and a confirmed discard. */
  readonly onClose: () => void;
  readonly size?: OverlaySize;
  /** `false` keeps focus where it is when the body is long and its first control is far down (the close dialog of a stock period). */
  readonly initialFocus?: boolean;
  /** An `OverlayHeader`; it holds the dialog's accessible name. */
  readonly header: ReactNode;
  /** An `OverlayFooter`. */
  readonly footer: ReactNode;
  /** The body: `FormSection`s, or anything else the task needs. */
  readonly children?: ReactNode;
  /** Unsaved input: closing then asks "Bỏ thay đổi?" first. */
  readonly dirty?: boolean;
  /** While true nothing closes the dialog. */
  readonly busy?: boolean;
  /** `alertdialog` for a question that must be answered (a danger dialog); it then ignores a click on the backdrop. */
  readonly role?: 'dialog' | 'alertdialog';
  readonly className?: string;
  /** Extra attributes for the body region. */
  readonly bodyClassName?: string;
}

/**
 * The shell of every short form task opened from a list: a centred dialog, a bottom sheet on a phone, built from the
 * dialog primitive without changing it (docs/design/dialogs.md, "Thành phần bọc"). The header and footer stay and only
 * the body scrolls. A dialog that is a route uses `RouteDialog` with the same `header`, `size` and `status` instead;
 * this one is for a dialog the page opens with its own state.
 *
 * Esc, ×, the backdrop and Cancel all ask first while `dirty`, and none works while `busy`.
 */
export function FormDialog({
  open,
  onClose,
  size = 'md',
  header,
  footer,
  children,
  dirty = false,
  busy = false,
  role = 'dialog',
  className,
  bodyClassName,
  initialFocus,
}: FormDialogProps): ReactElement {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const requestClose = useCallback(() => {
    if (busy) return;
    if (dirty) setAsking(true);
    else onClose();
  }, [busy, dirty, onClose]);
  const value = useMemo(() => ({ requestClose }), [requestClose]);
  const built = useEverOpen(open);
  const askBuilt = useEverOpen(asking);
  if (!built) return <></>;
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
            data-slot='dialog-content'
            data-form='identity'
            role={role}
            {...(initialFocus === undefined ? {} : { initialFocus })}
            className={cn(IDENTITY_PANEL, OVERLAY_SIZE[size], className)}
          >
            {header}
            {/* A dialog with nothing to put in the body (a plain question) draws no empty band between head and foot. */}
            {children === undefined ||
            children === null ||
            children === false ? null : (
              <OverlayBody className={bodyClassName}>{children}</OverlayBody>
            )}
            {footer}
            <DialogClose
              render={
                <Button
                  variant='ghost'
                  size='icon-sm'
                  className='absolute top-4 right-4'
                />
              }
              // The close button asks like Esc: the discard question belongs to `requestClose`, not to the primitive.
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
