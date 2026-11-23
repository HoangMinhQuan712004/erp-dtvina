import { useTranslation } from '@nocobase/i18n/client';
import { Building2Icon, ChevronRightIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';

import {
  totalMembers,
  unitTone,
  type OrgTree,
  type OrgUnitRow,
} from '../model.js';
import { pathTo, type ChartTargets } from './model.js';

/** Results listed at most on a phone; a longer list is narrowed by typing more. */
const MAX_RESULTS = 40;

/**
 * The chart on a phone, read level by level (mục 7, "Sơ đồ trên điện thoại, dạng Danh sách"): the chain above as
 * buttons, the unit stood on with its head and people, then the units below it as 64px cards; a tap goes down. A
 * search lists its matches instead; a highlight outlines the matching cards and counts matches inside the others.
 */
export function DrillList({
  all,
  tree,
  at,
  targets,
  marked,
  inside,
  onDrill,
  onOpen,
}: {
  readonly all: OrgTree;
  readonly tree: OrgTree;
  readonly at: string | null;
  readonly targets: ChartTargets;
  readonly marked: ReadonlySet<string>;
  readonly inside: ReadonlyMap<string, number>;
  readonly onDrill: (unitId: string) => void;
  readonly onOpen: (unitId: string, tab: 'overview' | 'members') => void;
}): ReactElement {
  const { t } = useTranslation();
  const card = (unit: OrgUnitRow) => {
    const below = (tree.children.get(unit.id) ?? []).length;
    const count = inside.get(unit.id) ?? 0;
    return (
      <li key={unit.id}>
        <button
          type='button'
          data-marked={marked.has(unit.id) || undefined}
          onClick={() => onDrill(unit.id)}
          className={cn(
            'flex min-h-16 w-full items-center gap-2.5 rounded-lg border bg-card px-2.5 py-2 text-left',
            'focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
            'data-marked:border-tone-amber data-marked:ring-1 data-marked:ring-tone-amber',
            !unit.active && 'bg-muted text-muted-foreground',
          )}
        >
          <IconTile
            icon={Building2Icon}
            tone={unit.active ? unitTone(all, unit.id) : 'slate'}
            size={32}
          />
          <span className='min-w-0 flex-1'>
            <span className='block truncate font-medium'>{unit.title}</span>
            <span className='mt-0.5 block truncate text-[13px] text-muted-foreground'>
              {unit.head ? (
                unit.head.name
              ) : unit.effective ? (
                <span className='text-(--status-warning)'>
                  {t('orgChart.chart.noHead')}
                </span>
              ) : (
                t('orgChart.chart.archived')
              )}
              {', '}
              {t('orgChart.chart.people', {
                count: totalMembers(tree, unit.id),
              })}
            </span>
          </span>
          {count ? (
            <span
              title={t('orgChart.chart.insideHint', { count })}
              className='rounded-md border border-(--status-warning)/30 bg-(--status-warning-background) px-1.5 text-[11px] leading-5 font-semibold text-(--status-warning) tabular-nums'
            >
              {count}
            </span>
          ) : null}
          {below ? (
            <span className='flex shrink-0 items-center gap-0.5 text-[13px] text-muted-foreground tabular-nums'>
              {below}
              <ChevronRightIcon className='size-4' aria-hidden />
            </span>
          ) : null}
        </button>
      </li>
    );
  };

  if (targets.kind === 'search') {
    return (
      <div className='min-h-0 flex-1 overflow-auto px-3 pt-2 pb-20'>
        <p className='mb-2 text-sm text-muted-foreground' role='status'>
          {t('orgChart.chart.matches', { count: targets.ids.length })}
        </p>
        <ul className='flex flex-col gap-2'>
          {targets.ids
            .slice(0, MAX_RESULTS)
            .map((id) => tree.byId.get(id))
            .filter((unit): unit is OrgUnitRow => Boolean(unit))
            .map(card)}
        </ul>
      </div>
    );
  }

  const focus = at ? tree.byId.get(at) : undefined;
  if (!focus) {
    return (
      <p className='p-4 text-sm text-muted-foreground'>
        {t('orgChart.chart.empty')}
      </p>
    );
  }
  const chain = pathTo(tree, focus.id);
  const children = tree.children.get(focus.id) ?? [];
  return (
    <div className='min-h-0 flex-1 overflow-auto px-3 pt-1 pb-20'>
      <nav
        aria-label={t('orgChart.chart.path')}
        className='-mx-3 flex gap-1.5 overflow-x-auto px-3 py-2 [scrollbar-width:none]'
      >
        {chain.map((unit) => (
          <Button
            key={unit.id}
            variant='outline'
            size='sm'
            aria-current={unit.id === focus.id ? 'page' : undefined}
            className='max-w-56 shrink-0'
            onClick={() => onDrill(unit.id)}
          >
            <span className='truncate'>{unit.title}</span>
          </Button>
        ))}
      </nav>
      <section className='mb-3 flex flex-col gap-2 rounded-xl border bg-card p-3'>
        <div className='flex items-center gap-2.5'>
          <IconTile
            icon={Building2Icon}
            tone={focus.active ? unitTone(all, focus.id) : 'slate'}
            size={32}
          />
          <h3 className='min-w-0 flex-1 text-base font-semibold'>
            {focus.title}
          </h3>
        </div>
        <p className='flex flex-wrap items-center gap-2 text-sm'>
          <span className='w-20 text-xs text-muted-foreground'>
            {t('orgChart.card.head')}
          </span>
          {focus.head ? (
            <span className='inline-flex items-center gap-1.5'>
              <PersonAvatar
                id={focus.head.id}
                name={focus.head.name}
                size={24}
                decorative
              />
              {focus.head.name}
            </span>
          ) : focus.effective ? (
            <StatusBadge tone='warning' size='sm'>
              {t('orgChart.chart.noHead')}
            </StatusBadge>
          ) : (
            <span className='text-muted-foreground'>
              {t('orgChart.card.nobody')}
            </span>
          )}
        </p>
        <p className='flex flex-wrap items-center gap-2 text-sm'>
          <span className='w-20 text-xs text-muted-foreground'>
            {t('orgChart.card.people')}
          </span>
          {t('orgChart.card.peopleValue', {
            total: totalMembers(tree, focus.id),
            direct: focus.memberCount,
          })}
        </p>
        <div className='mt-1 flex gap-2'>
          <Button size='lg' onClick={() => onOpen(focus.id, 'overview')}>
            {t('orgChart.card.open')}
          </Button>
          <Button
            variant='outline'
            size='lg'
            onClick={() => onOpen(focus.id, 'members')}
          >
            {t('orgChart.card.members')}
          </Button>
        </div>
      </section>
      <h4 className='mb-2 px-0.5 text-sm font-medium text-muted-foreground'>
        {t('orgChart.chart.below', { count: children.length })}
      </h4>
      {children.length ? (
        <ul className='flex flex-col gap-2'>{children.map(card)}</ul>
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t('orgChart.chart.noneBelow')}
        </p>
      )}
    </div>
  );
}
