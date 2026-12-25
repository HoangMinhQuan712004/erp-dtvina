import { useTranslation } from '@nocobase/i18n/client';
import { CircleHelp } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import { FormDialog } from './form-dialog.js';
import type { OverlaySize } from './overlay-context.js';
import { OverlayFooter } from './overlay-footer.js';
import { DangerLead, OverlayHeader, TileLead } from './overlay-header.js';

export interface ConfirmDialogProps {
  readonly open?: boolean;
  readonly onClose: () => void;
  /** The question or the name of the thing: it is the dialog's accessible name together with the eyebrow. */
  readonly title: ReactNode;
  /** The small line above the title: the task ("Chuyển đơn vị"). */
  readonly eyebrow?: ReactNode;
  /** `DangerLead` for a danger tone, none for a neutral one unless the page gives a tile or avatars. */
  readonly lead?: ReactNode;
  /** Chips under the title. */
  readonly meta?: ReactNode;
  /** One or two sentences that say what happens. */
  readonly description?: ReactNode;
  /** More body under the description: a list of what is affected. */
  readonly children?: ReactNode;
  /** A server error that belongs to nothing in the body. */
  readonly error?: ReactNode;
  /** The words on the primary button: they name the task ("Chuyển đơn vị", "Xoá 3 hồ sơ"), never "OK". */
  readonly confirmLabel: ReactNode;
  readonly pendingLabel?: string;
  /** `danger` (default) is a solid red button; `neutral` the primary colour, for a step that loses nothing. */
  readonly tone?: 'danger' | 'neutral';
  readonly busy?: boolean;
  readonly disabled?: boolean;
  readonly onConfirm: () => void;
  /** Said on the left of the footer, for what cannot be undone ("Không hoàn tác được"). */
  readonly note?: ReactNode;
  readonly size?: OverlaySize;
  /** A result or an explanation with nothing to confirm: one "Đóng" button, no Cancel. */
  readonly informational?: boolean;
  /** Replaces "Huỷ" ("Đóng" for a dialog whose only other way out is to act). */
  readonly cancelLabel?: ReactNode;
  /** Content for the left of the footer, under its status line. */
  readonly extra?: ReactNode;
}

/**
 * The one-step question (docs/design/dialogs.md, "Nguy hiểm" and "Khi nào dùng hộp"): replaces `ConfirmAction` and the
 * hand-built `AlertDialog`s. A head with the lead and the question, one or two sentences, whatever the page lists under
 * them, and a footer whose primary button names the task: solid red for a danger, the primary colour for a neutral
 * step. With `informational` it is a message with a single "Đóng" button. For a choice between ways to settle
 * something (disable or delete) use `DangerDialog`.
 */
export function ConfirmDialog({
  open = true,
  onClose,
  title,
  eyebrow,
  lead,
  meta,
  description,
  children,
  error,
  confirmLabel,
  pendingLabel,
  tone = 'danger',
  busy = false,
  disabled = false,
  onConfirm,
  note,
  size = 'sm',
  informational = false,
  cancelLabel,
  extra,
}: ConfirmDialogProps): ReactElement {
  const { t } = useTranslation();
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      size={size}
      busy={busy}
      role={informational ? 'dialog' : 'alertdialog'}
      header={
        <OverlayHeader
          lead={
            lead ??
            (informational ? undefined : tone === 'danger' ? (
              <DangerLead />
            ) : (
              <TileLead icon={CircleHelp} tone='slate' />
            ))
          }
          eyebrow={eyebrow}
          title={title}
          meta={meta}
        />
      }
      footer={
        <OverlayFooter
          cleanText={note ?? ' '}
          extra={extra}
          hideCancel={informational}
          cancelLabel={cancelLabel}
          primary={
            informational
              ? { label: t('actions.close'), onClick: onClose, quiet: true }
              : {
                  label: confirmLabel,
                  destructive: tone === 'danger',
                  busy,
                  pendingLabel: pendingLabel ?? t('overlay.working'),
                  disabled,
                  onClick: onConfirm,
                }
          }
        />
      }
    >
      {error}
      {description ? (
        // A <div>: callers pass paragraphs and spans, which a <p> would not hold (hydration, UX review 2026-11-21 F27).
        <div className='text-sm leading-[1.5]'>{description}</div>
      ) : null}
      {children}
    </FormDialog>
  );
}
