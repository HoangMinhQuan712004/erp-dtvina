import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { DiscardScope } from '#components/discard-guard';
import { SaveBar } from '#components/list-detail';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';

/**
 * The bar under a screen edited cell by cell: "N thay đổi", Bỏ and Lưu. Nothing at all while nothing changed. Leaving
 * the page with changes asks first.
 */
export function CellSaveBar({
  count,
  saving,
  error,
  detail,
  onDiscard,
  onSave,
  row,
}: {
  /** The changes stand beside the count, on one row. */
  readonly row?: boolean;
  readonly count: number;
  readonly saving: boolean;
  /** Why the last save was refused, in words. */
  readonly error?: ReactNode;
  /** What the changes are, in words. */
  readonly detail?: ReactNode;
  readonly onDiscard: () => void;
  readonly onSave: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      <DiscardScope containerRef={null} dirty={count > 0} />
      {count > 0 ? (
        <div className='sticky bottom-0 z-20 -mx-3 md:-mx-5'>
          <SaveBar
            row={row}
            title={t('cellEdit.changes', { count })}
            status={
              error ? (
                <span role='alert' className='text-destructive'>
                  {error}
                </span>
              ) : (
                detail
              )
            }
            end={
              <>
                <Button
                  variant='outline'
                  className='!border-border !text-foreground'
                  disabled={saving}
                  onClick={onDiscard}
                >
                  {t('cellEdit.discard')}
                </Button>
                <PendingButton busy={saving} onClick={onSave}>
                  {t('cellEdit.save')}
                </PendingButton>
              </>
            }
          />
        </div>
      ) : null}
    </>
  );
}
