import { useTranslation } from '@nocobase/i18n/client';
import { Redo2, Undo2 } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import { SaveBar } from '#components/list-detail';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';

/**
 * The SaveBar of a matrix editing session, on the shared bar (mục 4): what is being edited, the change count, Hoàn tác
 * and Làm lại, the session's own actions, Xem thay đổi, Bỏ thay đổi (Thoát while nothing changed) and Lưu.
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
  /** "Đang sửa quyền của Kế toán". */
  readonly label: string;
  /** "3 module đã đổi", or undefined for none. */
  readonly count: string | undefined;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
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
  return (
    <SaveBar
      title={label}
      status={
        <span
          aria-live='polite'
          className={dirty ? 'text-foreground' : undefined}
        >
          {count ?? t('permissionMatrix.edit.noChanges')}
        </span>
      }
      start={
        <>
          <Button
            variant='ghost'
            size='icon-sm'
            className='pointer-coarse:size-10'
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
            className='pointer-coarse:size-10'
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
            variant='outline'
            className='pointer-coarse:h-10'
            disabled={!dirty || saving}
            onClick={onReview}
          >
            {t('permissionMatrix.edit.review')}
          </Button>
          <Button
            variant='outline'
            className='pointer-coarse:h-10'
            disabled={saving}
            onClick={onDiscard}
          >
            {t(
              dirty
                ? 'permissionMatrix.edit.discard'
                : 'permissionMatrix.edit.exit',
            )}
          </Button>
          <PendingButton
            busy={saving}
            disabled={!dirty || blocked}
            className='pointer-coarse:h-10'
            onClick={onSave}
          >
            {t('permissionMatrix.edit.save')}
          </PendingButton>
        </>
      }
    />
  );
}
