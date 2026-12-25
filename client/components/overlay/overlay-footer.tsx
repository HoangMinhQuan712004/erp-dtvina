import { useTranslation } from '@nocobase/i18n/client';
import { CircleAlert } from 'lucide-react';
import {
  useEffect,
  useRef,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { Kbd } from '#components/ui/kbd';

import { useOverlayClose } from './overlay-context.js';

/** The primary button: it names the task and the count ("Chuyển 3 người", "Tắt tài khoản"), never just "OK". */
export interface OverlayPrimary {
  readonly label: ReactNode;
  /** A `<form>` in the body this button submits (`type='submit'`), or a click handler. */
  readonly form?: string;
  readonly onClick?: () => void;
  /** Disabled while the form cannot be saved; the status on the left says why. */
  readonly disabled?: boolean;
  readonly busy?: boolean;
  readonly pendingLabel?: string;
  /** A red button for an action that removes or locks something. */
  readonly destructive?: boolean;
  /** Only closes a message ("Đóng"): outlined and without the key hint, so the screen keeps its one solid button. */
  readonly quiet?: boolean;
}

export interface OverlayFooterProps {
  readonly primary: OverlayPrimary;
  /** Labels of the fields that differ from what was saved ("Email"). Empty or absent: nothing has changed. */
  readonly changed?: readonly string[];
  /** Puts every changed field back. Shown next to the changed fields as "Hoàn tác". */
  readonly onUndo?: () => void;
  /** Errors in the form; the footer says how many and wins over everything else on the left. */
  readonly errorCount?: number;
  /** What the dialog does or what follows when nothing has changed: "Không hoàn tác được", "Tạo xong, hồ sơ mở ở tab Quyền". */
  readonly note?: ReactNode;
  /** Replaces "Chưa có thay đổi" on the left, for a dialog that has no "changes" (a confirmation). */
  readonly cleanText?: ReactNode;
  /** Defaults to closing the dialog, which asks first while the form has unsaved changes. */
  readonly onCancel?: () => void;
  readonly cancelLabel?: ReactNode;
  /** No Cancel (a result screen with one "Xong"). */
  readonly hideCancel?: boolean;
  /** Extra content on the left, under the status line (a link such as "Mở hồ sơ"). */
  readonly extra?: ReactNode;
  readonly className?: string;
}

const isApple = (): boolean =>
  typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/u.test(navigator.platform || navigator.userAgent);

/**
 * The footer of an identity dialog (docs/design/dialogs.md, "Chân hộp"): the dialog's own colour with a hairline above,
 * never a grey band. On the left the state, one of: the errors ("1 lỗi cần sửa", red), what changed with "Hoàn tác",
 * the sentence that says what happens, or "Chưa có thay đổi". On the right a text-style Cancel and the one primary
 * button, both hugging their text (88px at least). `Ctrl ↵` (`⌘ ↵` on a Mac) presses the primary button from anywhere in
 * the dialog and Esc closes it; both hints show only under a mouse. On a phone the footer is two rows: the state, then
 * the two buttons sharing the row at 44px, with no hints.
 */
export function OverlayFooter({
  primary,
  changed,
  onUndo,
  errorCount = 0,
  note,
  cleanText,
  onCancel,
  cancelLabel,
  hideCancel = false,
  extra,
  className,
}: OverlayFooterProps): ReactElement {
  const { t } = useTranslation();
  const { requestClose } = useOverlayClose();
  const footerRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);
  // The dialog this footer belongs to hears Ctrl+Enter anywhere inside it (a field, the panel after a touch).
  useEffect(() => {
    const dialog = footerRef.current?.closest<HTMLElement>(
      '[role="dialog"], [role="alertdialog"]',
    );
    if (!dialog) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== 'Enter' ||
        !(event.ctrlKey || event.metaKey) ||
        event.defaultPrevented
      )
        return;
      const button = primaryRef.current;
      if (!button || button.disabled) return;
      event.preventDefault();
      button.click();
    };
    dialog.addEventListener('keydown', onKeyDown);
    return () => dialog.removeEventListener('keydown', onKeyDown);
  }, []);
  const mac = isApple();
  const fields = changed ?? [];
  const undo =
    fields.length > 0 && onUndo ? (
      <button
        type='button'
        className='rounded-sm text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
        onClick={onUndo}
      >
        {t('overlay.undo')}
      </button>
    ) : null;
  // One line of state: errors first (Hoàn tác stays beside them, it is what a person in trouble reaches for), then
  // the work in progress, then what changed, then the quiet default.
  const status: ReactNode =
    errorCount > 0 ? (
      <span
        data-state='error'
        className='inline-flex flex-wrap items-center gap-x-2 gap-y-0.5'
      >
        <span className='inline-flex items-center gap-1.5 text-destructive'>
          <CircleAlert aria-hidden className='size-3.5 shrink-0' />
          {t('overlay.errors', { count: errorCount })}
        </span>
        {undo}
      </span>
    ) : primary.busy ? (
      <span data-state='busy' className='text-muted-foreground'>
        {t('overlay.saving')}
      </span>
    ) : fields.length > 0 ? (
      <span
        data-state='changed'
        className='inline-flex flex-wrap items-center gap-x-2 gap-y-0.5'
      >
        <span className='inline-flex items-center gap-1.5'>
          <span
            aria-hidden
            className='size-1.5 shrink-0 rounded-full bg-(--status-success)'
          />
          <span>
            {fields.length <= 2
              ? t('overlay.changed', { fields: fields.join(', ') })
              : t('overlay.changedMany', { count: fields.length })}
          </span>
        </span>
        {undo}
      </span>
    ) : (
      <span data-state='clean' className='text-muted-foreground'>
        {note ?? cleanText ?? t('overlay.clean')}
      </span>
    );
  const buttonProps: ComponentProps<typeof PendingButton> = {
    busy: Boolean(primary.busy),
    pendingLabel: primary.pendingLabel ?? t('settings.saving'),
    disabled: primary.disabled,
    // A destructive primary is a solid red button that names the task (Atlassian "danger"), never the pale tinted
    // `destructive` variant of the primitive, which reads as disabled. The variant stays `default` and the colours are
    // overridden here, so `client/components/ui/` is untouched.
    variant: primary.quiet ? 'outline' : 'default',
    ...(primary.form
      ? { type: 'submit' as const, form: primary.form }
      : { type: 'button' as const, onClick: primary.onClick }),
    children: (
      <>
        {primary.label}
        {primary.quiet ? null : <Kbd
          aria-hidden
          className='ml-1 hidden bg-primary-foreground/20 text-current pointer-fine:inline-flex max-sm:pointer-fine:hidden'
        >
          {mac ? '⌘ ↵' : 'Ctrl ↵'}
        </Kbd>}
      </>
    ),
  };
  return (
    <div
      ref={footerRef}
      data-slot='overlay-footer'
      className={cn(
        'flex shrink-0 items-center justify-between gap-3 border-t bg-popover px-4 py-3 sm:px-(--overlay-pad)',
        'max-sm:flex-col max-sm:items-stretch max-sm:gap-2 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))]',
        className,
      )}
    >
      <div
        data-slot='overlay-status'
        aria-live='polite'
        className='flex min-w-0 flex-col gap-0.5 text-[12.5px] leading-4'
      >
        {status}
        {extra}
      </div>
      <div
        data-slot='overlay-actions'
        className='flex shrink-0 items-center gap-2 max-sm:grid max-sm:grid-cols-2 max-sm:*:min-h-11'
      >
        {hideCancel ? null : (
          <Button
            type='button'
            variant='ghost'
            disabled={primary.busy}
            onClick={onCancel ?? requestClose}
            className='min-w-22'
          >
            {cancelLabel ?? t('settings.cancel')}
            <Kbd
              aria-hidden
              className='ml-1 hidden pointer-fine:inline-flex max-sm:pointer-fine:hidden'
            >
              Esc
            </Kbd>
          </Button>
        )}
        <PendingButton
          ref={primaryRef}
          {...buttonProps}
          className={cn(
            // `transition-none`: enabling the button is instant, not a 150ms fade that a quick glance reads as locked.
            'min-w-22 transition-none',
            // A phone button with a long name ("Trả lại cho <tên>") takes a second line instead of being cut.
            'max-sm:h-auto max-sm:min-w-0 max-sm:py-1.5 max-sm:whitespace-normal',
            primary.destructive &&
              'bg-destructive-solid text-destructive-solid-foreground hover:bg-destructive-solid/90 focus-visible:border-destructive focus-visible:ring-destructive/40',
            hideCancel && 'max-sm:col-span-full',
          )}
        />
      </div>
    </div>
  );
}
