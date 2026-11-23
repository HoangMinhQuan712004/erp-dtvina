import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback } from 'react';

/**
 * "Gán thì lưu ngay" (access-redesign.md, "Nguyên tắc" 2): a role assignment, a membership or a position is saved at
 * once and its toast offers Hoàn tác, which applies the reverse change. Only the role's matrix keeps a draft.
 */
export interface UndoableChange {
  /** Makes the change; a refusal throws and nothing is announced. */
  readonly apply: () => Promise<void>;
  /** Makes the reverse change, from the toast's Hoàn tác. */
  readonly undo: () => Promise<void>;
  /** The toast after the change, for instance "Đã gán Kế toán cho Lan". */
  readonly title: string;
  /** A second line of that toast, such as who was left as they were. */
  readonly description?: string;
  /** The toast after Hoàn tác. */
  readonly undone: string;
  /** Reloads what shows the assignments; runs after the change and again after Hoàn tác. */
  readonly onDone: () => void;
  /** A refusal of the reverse change; the change itself throws to the caller. */
  readonly onUndoError: (error: unknown) => void;
}

/** Saves a change at once and offers Hoàn tác in its toast. */
export function useUndoableChange(): (change: UndoableChange) => Promise<void> {
  const { t } = useTranslation();
  const toaster = useToaster();
  return useCallback(
    async (change: UndoableChange) => {
      await change.apply();
      change.onDone();
      const id = `assign-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      toaster.show({
        id,
        type: 'success',
        title: change.title,
        description: change.description,
        action: {
          label: t('permissionAdmin.assign.undo'),
          onClick: () => {
            toaster.close(id);
            void change
              .undo()
              .then(() => {
                toaster.show({ type: 'success', title: change.undone });
                change.onDone();
              })
              .catch(change.onUndoError);
          },
        },
      });
    },
    [t, toaster],
  );
}
