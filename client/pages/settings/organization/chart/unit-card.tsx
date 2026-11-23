import { useTranslation } from '@nocobase/i18n/client';
import { Building2Icon, XIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';

import {
  totalMembers,
  unitTone,
  type OrgTree,
  type OrgUnitRow,
} from '../model.js';
import {
  openIssues,
  overviewPath,
  type UnitOverviewData,
} from '../overview/model.js';
import { pathTo } from './model.js';

/**
 * The picked unit's card on the chart (mục 5, "Bấm một ô"): head, deputies, people and the first three things to fix,
 * with Mở đơn vị, Thành viên and Đơn vị con. Floats at the top right; on a phone it is a sheet at the bottom.
 */
export function UnitCard({
  unit,
  tree,
  sheet,
  onClose,
  onOpen,
}: {
  readonly unit: OrgUnitRow;
  readonly tree: OrgTree;
  readonly sheet: boolean;
  readonly onClose: () => void;
  readonly onOpen: (
    unitId: string,
    tab: 'overview' | 'members' | 'children',
  ) => void;
}): ReactElement {
  const { t } = useTranslation();
  const overview = useListData<{ data: UnitOverviewData }>(
    overviewPath(unit.id),
  );
  const issues = openIssues(overview.data?.data.issues ?? [])
    .filter((issue) => issue.key !== 'noUnit')
    .slice(0, 3);
  const path = pathTo(tree, unit.id).slice(0, -1);
  const hasChildren = (tree.children.get(unit.id) ?? []).length > 0;
  const deputies = unit.deputies.slice(0, 3);
  return (
    <aside
      aria-label={t('orgChart.card.label', { unit: unit.title })}
      className={cn(
        'absolute z-10 flex flex-col gap-2 overflow-auto border bg-card p-3 text-sm text-card-foreground shadow-lg',
        sheet
          ? 'inset-x-0 bottom-0 max-h-[55%] rounded-t-2xl'
          : 'top-3 right-3 max-h-[calc(100%-5rem)] w-[330px] rounded-xl',
      )}
    >
      <div className='flex items-start gap-2.5'>
        <IconTile
          icon={Building2Icon}
          tone={unit.active ? unitTone(tree, unit.id) : 'slate'}
          size={32}
        />
        <h3 className='min-w-0 flex-1 self-center text-[15px] leading-5 font-semibold'>
          {unit.title}
          {!unit.active ? (
            <StatusBadge tone='neutral' size='sm' className='ml-2 align-middle'>
              {t('orgChart.chart.archived')}
            </StatusBadge>
          ) : null}
        </h3>
        <Button
          variant='ghost'
          size='icon-sm'
          aria-label={t('orgChart.card.close')}
          onClick={onClose}
        >
          <XIcon />
        </Button>
      </div>
      <p className='flex min-w-0 flex-wrap gap-x-2 text-xs text-muted-foreground'>
        <code className='font-mono'>{unit.id}</code>
        <span className='min-w-0 truncate'>
          {path.length
            ? path.map((up) => up.title).join(' › ')
            : t('orgChart.card.topLevel')}
        </span>
      </p>
      <dl className='flex flex-col gap-1.5'>
        <Line label={t('orgChart.card.head')}>
          {unit.head ? (
            <Person id={unit.head.id} name={unit.head.name} />
          ) : unit.effective ? (
            <StatusBadge tone='warning' size='sm'>
              {t('orgChart.chart.noHead')}
            </StatusBadge>
          ) : (
            <span className='text-muted-foreground'>
              {t('orgChart.card.nobody')}
            </span>
          )}
        </Line>
        {deputies.length ? (
          <Line label={t('orgChart.card.deputies')}>
            {deputies.map((person) => (
              <Person key={person.id} id={person.id} name={person.name} />
            ))}
            {unit.deputies.length > deputies.length ? (
              <span className='text-muted-foreground'>
                {t('orgChart.card.more', {
                  count: unit.deputies.length - deputies.length,
                })}
              </span>
            ) : null}
          </Line>
        ) : null}
        <Line label={t('orgChart.card.people')}>
          {t('orgChart.card.peopleValue', {
            total: totalMembers(tree, unit.id),
            direct: unit.memberCount,
          })}
        </Line>
        {issues.length ? (
          <Line label={t('orgChart.card.issues')}>
            <span className='flex flex-col gap-0.5'>
              {issues.map((issue) => (
                <span key={issue.key}>
                  {t(`orgChart.issues.${issue.key}`)}:{' '}
                  <b className='tabular-nums'>{issue.count}</b>
                </span>
              ))}
            </span>
          </Line>
        ) : null}
      </dl>
      <div className='mt-1 flex flex-wrap gap-2'>
        <Button
          size={sheet ? 'lg' : 'sm'}
          onClick={() => onOpen(unit.id, 'overview')}
        >
          {t('orgChart.card.open')}
        </Button>
        <Button
          variant='outline'
          size={sheet ? 'lg' : 'sm'}
          onClick={() => onOpen(unit.id, 'members')}
        >
          {t('orgChart.card.members')}
        </Button>
        {hasChildren ? (
          <Button
            variant='outline'
            size={sheet ? 'lg' : 'sm'}
            onClick={() => onOpen(unit.id, 'children')}
          >
            {t('orgChart.card.children')}
          </Button>
        ) : null}
      </div>
    </aside>
  );
}

function Line({
  label,
  children,
}: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className='flex gap-2'>
      <dt className='w-20 shrink-0 pt-0.5 text-xs text-muted-foreground'>
        {label}
      </dt>
      <dd className='flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1'>
        {children}
      </dd>
    </div>
  );
}

function Person({
  id,
  name,
}: {
  readonly id: string;
  readonly name: string;
}): ReactElement {
  return (
    <span className='inline-flex min-w-0 items-center gap-1.5'>
      <PersonAvatar id={id} name={name} size={24} decorative />
      <span className='truncate'>{name}</span>
    </span>
  );
}
