import { useTranslation } from '@nocobase/i18n/client';
import { Loader2 } from 'lucide-react';
import {
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';
import { cn } from 'cn';

import { FormDialog } from '#components/overlay';
import { Button } from '#components/ui/button';
import { DialogTitle } from '#components/ui/dialog';
import { Kbd } from '#components/ui/kbd';

/** The sizes of a document dialog: a confirmation, a form of up to six fields, a picker with a table, an order's lines. */
export type DocDialogSize = 'sm' | 'md' | 'lg' | 'xl';

const WIDTH: Record<DocDialogSize, string> = {
  sm: 'sm:max-w-[24rem]',
  md: 'sm:max-w-[32rem]',
  lg: 'sm:max-w-[44rem]',
  // A table of lines with a picture in each.
  xl: 'sm:max-w-[56rem]',
};

/**
 * The dialog of a document (docs/design/accounting-ui.md, "Hộp thoại và lớp phủ"): three sizes, never a width chosen per
 * dialog; a bottom sheet under 640px. Its head is a small line naming the kind of document and the title, a verb
 * ("Ghi nhận thanh toán"); its foot is one row: on the left a note of what will happen ("Tạo phiếu nháp hai dòng, chưa ghi
 * sổ") or a link, on the right "Huỷ" (quiet, `Esc` written in it) and the main button last (`Enter` written in it, the key
 * that presses it unless the cursor is in a multi-line box, where it is `Ctrl Enter`). The key is written only while
 * the cursor stands where it works, and never on a button that destroys: Enter does not delete.
 *
 * A document dialog never opens another dialog; a pick list is a popover on its field. It sits on the shared
 * `FormDialog`, so closing asks first while `dirty`.
 */
export function DocDialog({
  open,
  onClose,
  size = 'md',
  kind,
  title,
  note,
  primary,
  dirty,
  busy,
  children,
  cancelLabel,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly size?: DocDialogSize;
  /** The small line above the title: the kind of document ("Hoá đơn bán"). */
  readonly kind?: ReactNode;
  readonly title: ReactNode;
  /** The left of the foot. */
  readonly note?: ReactNode;
  readonly primary: {
    readonly label: ReactNode;
    readonly onSelect: () => void;
    readonly disabled?: boolean;
    readonly destructive?: boolean;
  };
  readonly dirty?: boolean;
  readonly busy?: boolean;
  /** Instead of "Huỷ", where "Huỷ" would read as the step itself. */
  readonly cancelLabel?: ReactNode;
  readonly children?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  // Where the cursor is, in the body: the key written on the main button is the one that works from there.
  const [key, setKey] = useState<'Enter' | 'Ctrl Enter'>();
  // A button or a link takes its own Enter; a list's option too.
  const keyFrom = (target: HTMLElement): 'Enter' | 'Ctrl Enter' | undefined =>
    primary.destructive ||
    target.closest('button,a,[role="option"],[role="combobox"]')
      ? undefined
      : target.tagName === 'TEXTAREA'
        ? 'Ctrl Enter'
        : 'Enter';
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    const wanted = keyFrom(event.target as HTMLElement);
    if (!wanted) return;
    if (wanted === 'Ctrl Enter' && !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    if (!primary.disabled && !busy) primary.onSelect();
  };
  return (
    <FormDialog
      open={open}
      onClose={onClose}
      dirty={dirty}
      busy={busy}
      className={cn(WIDTH[size])}
      header={
        <div
          data-slot='doc-dialog-head'
          className='px-4 pt-5 pr-14 pb-3 sm:px-(--overlay-pad)'
        >
          {kind ? (
            <p className='text-xs text-muted-foreground'>{kind}</p>
          ) : null}
          <DialogTitle className='text-base font-semibold'>{title}</DialogTitle>
        </div>
      }
      footer={
        <div
          data-slot='doc-dialog-foot'
          className='flex items-center gap-3 border-t px-4 py-3 max-sm:flex-wrap sm:px-(--overlay-pad)'
        >
          <div
            className={cn(
              'min-w-0 flex-1 text-[12.5px] leading-4 text-muted-foreground max-sm:basis-full',
              // On a phone the two buttons share the whole width, the note above them.
              !note && 'max-sm:hidden',
            )}
          >
            {note}
          </div>
          <Button
            type='button'
            variant='ghost'
            className='max-sm:flex-1 max-sm:border-border pointer-coarse:h-11'
            disabled={busy}
            onClick={onClose}
          >
            {cancelLabel ?? t('doc.dialog.cancel')}
            <Kbd className='max-sm:hidden pointer-coarse:hidden'>Esc</Kbd>
          </Button>
          <Button
            type='button'
            variant={primary.destructive ? 'destructive' : 'default'}
            className='max-sm:flex-1 pointer-coarse:h-11'
            disabled={primary.disabled || busy}
            onClick={primary.onSelect}
          >
            {busy ? (
              <Loader2 data-icon='inline-start' className='animate-spin' />
            ) : null}
            {primary.label}
            {key && !primary.destructive ? (
              <Kbd className='pointer-coarse:hidden hidden bg-primary-foreground/20 text-primary-foreground sm:inline-flex'>
                {key}
              </Kbd>
            ) : null}
          </Button>
        </div>
      }
    >
      <div
        onKeyDown={onKeyDown}
        onFocus={(event) => setKey(keyFrom(event.target))}
        onBlur={() => setKey(undefined)}
      >
        {children}
      </div>
    </FormDialog>
  );
}
