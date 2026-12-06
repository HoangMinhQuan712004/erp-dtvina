import { useTranslation } from '@nocobase/i18n/client';
import { Redo2, Undo2 } from 'lucide-react';
import { useEffect, type ReactElement, type ReactNode } from 'react';

import { SaveBar } from '#components/list-detail';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { Kbd } from '#components/ui/kbd';

/**
 * The SaveBar of a matrix editing session, on the shared bar (mục 4, owner's review rule 10): what is being edited and
 * the state of the changes, which is itself the button that opens the review ("3 module đã đổi"); the tools as ghost
 * icon buttons (Hoàn tác, Làm lại, then the session's own in `extra`); Bỏ thay đổi (Thoát while nothing changed) as the
 * one secondary button and Lưu as the one primary button.
 */
export function MatrixSaveBar({
  label,
  count,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  extra,
  onReview,
  onDiscard,
  onSave,
  saving,
  blocked,
}: {
  /** "Đang sửa quyền". */
  readonly label: string;
  /** "3 module đã đổi", or undefined for none. */
  readonly count: string | undefined;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  /** The session's own tools: ghost buttons with an icon, `size='sm'`. */
  readonly extra?: ReactNode;
  readonly onReview: () => void;
  readonly onDiscard: () => void;
  readonly onSave: () => void;
  readonly saving: boolean;
  /** Save is refused (a conflict waits for a reload). */
  readonly blocked?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const dirty = count !== undefined;
  const mac =
    typeof navigator !== 'undefined' &&
    /Mac|iP(hone|ad)/u.test(navigator.platform);
  // Ctrl+S (⌘S) saves and Esc discards (or exits), as the hints on the two buttons say (owner-ref-entry, wave 6b). Esc is left
  // to a dialog, menu or list that is open, which closes first.
  const canSave = dirty && !saving && !blocked;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (
        (event.ctrlKey || event.metaKey) &&
        !event.altKey &&
        event.key.toLowerCase() === 's'
      ) {
        event.preventDefault();
        if (canSave) onSave();
        return;
      }
      if (event.key !== 'Escape' || saving) return;
      if (document.querySelector('[role=dialog],[role=menu],[role=listbox]'))
        return;
      onDiscard();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canSave, onSave, onDiscard, saving]);
  const tool = 'pointer-coarse:size-10';
  return (
    <SaveBar
      title={label}
      status={
        <span aria-live='polite'>
          {saving ? (
            t('permissionMatrix.edit.saving')
          ) : dirty ? (
            // The count says what changed and opens the list of it: no separate "Xem thay đổi" button.
            <button
              type='button'
              className='-mx-1 rounded-sm px-1 font-medium text-primary underline decoration-primary/40 underline-offset-2 outline-none hover:decoration-primary focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:py-1'
              title={t('permissionMatrix.edit.review')}
              aria-haspopup='dialog'
              onClick={onReview}
            >
              {count}
            </button>
          ) : (
            t('permissionMatrix.edit.noChanges')
          )}
        </span>
      }
      start={
        <>
          <Button
            variant='ghost'
            size='icon-sm'
            className={tool}
            disabled={!canUndo || saving}
            aria-label={t('permissionMatrix.edit.undo')}
            title={t('permissionMatrix.edit.undo')}
            onClick={onUndo}
          >
            <Undo2 />
          </Button>
          <Button
            variant='ghost'
            size='icon-sm'
            className={tool}
            disabled={!canRedo || saving}
            aria-label={t('permissionMatrix.edit.redo')}
            title={t('permissionMatrix.edit.redo')}
            onClick={onRedo}
          >
            <Redo2 />
          </Button>
          {extra}
        </>
      }
      end={
        <>
          <Button
            variant='secondary'
            className='pointer-coarse:h-10'
            disabled={saving}
            onClick={onDiscard}
          >
            {t(
              dirty
                ? 'permissionMatrix.edit.discard'
                : 'permissionMatrix.edit.exit',
            )}
            <Kbd className='pointer-coarse:hidden'>Esc</Kbd>
          </Button>
          {/* The pending label is the button's own word, so Lưu keeps its normal width; "Đang lưu…" is the status. */}
          <PendingButton
            busy={saving}
            disabled={!dirty || blocked}
            pendingLabel={t('permissionMatrix.edit.save')}
            className='pointer-coarse:h-10'
            onClick={onSave}
          >
            {t('permissionMatrix.edit.save')}
            <Kbd className='ml-1 bg-primary-foreground/20 text-primary-foreground pointer-coarse:hidden'>
              {mac ? '⌘S' : 'Ctrl S'}
            </Kbd>
          </PendingButton>
        </>
      }
    />
  );
}
