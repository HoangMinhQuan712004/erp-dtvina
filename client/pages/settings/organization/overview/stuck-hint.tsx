import { useTranslation } from '@nocobase/i18n/client';
import { TriangleAlertIcon } from 'lucide-react';
import { useState, type ReactElement } from 'react';
import { cn } from 'cn';

import { TONE_CLASSES } from '#components/tone';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';

import { stuckHintOf, type StuckAnswer } from './stuck-model.js';

/** Hints put off with "Để sau" (the unit asked about and the unit the hint names): kept for the visit, so one stays away when the person moves between tabs. */
const putOff = new Set<string>();

/**
 * "Việc nên làm trước" of a unit's Tổng quan (storage/ui-workflow/vong-3/cai-dat-5-man-v2, 02-to-chuc): the one unit of
 * the branch that holds the most documents back for want of a head, a receiver or an enabled approver (M1,
 * `GET /api/erp/settingsFigures/stuck`), said in one sentence with what it costs and one button that fixes it. At most
 * one block; the others are counted ("1 việc khác"). Nothing is drawn while the answer is missing, refused or empty.
 */
export function StuckHint({
  unitId,
  branch,
  canEdit,
  onEdit,
  onSelect,
}: {
  readonly unitId: string;
  /** The unit and every unit below it, as the page's tree knows them. */
  readonly branch: ReadonlySet<string>;
  readonly canEdit: boolean;
  readonly onEdit: (unitId: string) => void;
  readonly onSelect: (unitId: string) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const answer = useListData<{ data: StuckAnswer }>(
    'erp/settingsFigures/stuck',
    true,
  );
  const [laterCount, setLaterCount] = useState(0);
  const hint = answer.data ? stuckHintOf(answer.data.data, branch) : undefined;
  // `laterCount` re-renders the block after "Để sau"; the set itself outlives the component.
  const key = `${unitId}:${hint?.unitId ?? ''}`;
  void laterCount;
  if (!hint || putOff.has(key)) return null;
  const amber = TONE_CLASSES.amber;
  const fixesHere = hint.reason === 'noHead' && canEdit;
  const same = hint.unitId === unitId;
  return (
    <section
      data-slot='stuck-hint'
      aria-label={t('orgChart.overview.stuck.label')}
      className={cn(
        'mb-4 flex items-start gap-3 rounded-lg border p-3 @min-[560px]:p-4',
        amber.soft,
        amber.border,
      )}
    >
      <TriangleAlertIcon aria-hidden className='mt-0.5 size-5 shrink-0' />
      <div className='flex min-w-0 flex-1 flex-col gap-1.5'>
        <p className='text-xs font-semibold'>
          {t('orgChart.overview.stuck.label')}
        </p>
        <p className='text-sm font-semibold text-foreground'>
          {t(`orgChart.overview.stuck.title.${hint.reason}`, {
            unit: hint.title ?? '',
            count: hint.documents,
          })}
        </p>
        <p className='text-sm text-muted-foreground'>
          {t(`orgChart.overview.stuck.effect.${hint.reason}`, {
            count: hint.documents,
          })}
        </p>
        <div className='mt-1.5 flex flex-wrap items-center gap-2'>
          {fixesHere && hint.unitId ? (
            <Button size='sm' onClick={() => onEdit(hint.unitId as string)}>
              {t('orgChart.overview.stuck.setHead')}
            </Button>
          ) : hint.unitId && !same ? (
            <Button size='sm' onClick={() => onSelect(hint.unitId as string)}>
              {t('orgChart.overview.stuck.open')}
            </Button>
          ) : null}
          <Button
            size='sm'
            variant='outline'
            onClick={() => {
              putOff.add(key);
              setLaterCount((count) => count + 1);
            }}
          >
            {t('orgChart.overview.stuck.later')}
          </Button>
          {hint.others > 0 ? (
            <span className='text-sm text-primary'>
              {t('orgChart.overview.stuck.others', { count: hint.others })}
            </span>
          ) : null}
        </div>
      </div>
    </section>
  );
}
