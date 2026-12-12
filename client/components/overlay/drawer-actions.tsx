import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';

import { useOverlayClose } from './overlay-context.js';

/**
 * The foot of a drawer (docs/design/lam-lai-5-module.md, "Phần chung"): "Huỷ" then the one primary button, in a row on the
 * right at every width, 44px tall on a touch screen. Pass it as the `footer` of a `RouteDrawer`; the drawer keeps room
 * for it, so it never covers the body's last line. An error that is not a field's goes in `error`, above the buttons.
 */
export function DrawerActions({
  primary,
  busy = false,
  disabled = false,
  form,
  onPrimary,
  cancelLabel,
  error,
  extra,
  summary,
}: {
  readonly primary: ReactNode;
  readonly busy?: boolean;
  readonly disabled?: boolean;
  /** The id of the form the primary button submits. */
  readonly form?: string;
  readonly onPrimary?: () => void;
  readonly cancelLabel?: ReactNode;
  readonly error?: ReactNode;
  /** Before "Huỷ", at the left of the foot (a text button such as "Xoá"). */
  readonly extra?: ReactNode;
  /** A one-line read-back of what Save will do: a muted block above the buttons, never a bordered box. */
  readonly summary?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const { requestClose } = useOverlayClose();
  return (
    <div
      data-slot='drawer-actions'
      className='flex w-full min-w-0 flex-wrap items-center gap-2'
    >
      {summary ? (
        <p
          data-slot='drawer-summary'
          aria-live='polite'
          className='basis-full rounded-md bg-muted/60 px-3 py-2 text-sm break-words'
        >
          {summary}
        </p>
      ) : null}
      {error ? (
        <p
          role='alert'
          className='min-w-0 basis-full text-sm break-words text-destructive'
        >
          {error}
        </p>
      ) : null}
      {extra ? (
        <div className='mr-auto'>{extra}</div>
      ) : (
        <div className='flex-1' />
      )}
      <Button
        type='button'
        variant='ghost'
        className='pointer-coarse:min-h-11'
        disabled={busy}
        onClick={requestClose}
      >
        {cancelLabel ?? t('settings.cancel')}
      </Button>
      <PendingButton
        type={form ? 'submit' : 'button'}
        form={form}
        busy={busy}
        disabled={disabled}
        className='pointer-coarse:min-h-11'
        onClick={onPrimary}
      >
        {primary}
      </PendingButton>
    </div>
  );
}
