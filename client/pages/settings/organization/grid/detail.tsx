/**
 * The unit chosen in the tree (mocks `mau-to-chuc-5`): its picture, name and code, "Sửa" and ⋯, two tabs (Tổng quan,
 * Nhân sự) and the body, which scrolls alone. Nhật ký is no tab here: ⋯ opens it in a drawer. An archived unit, which
 * the cards never carried, keeps a header with "Khôi phục" and its Nhân sự table.
 */
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArchiveIcon,
  ArrowLeftIcon,
  EllipsisIcon,
  GitBranchIcon,
  PencilIcon,
  UserPlusIcon,
} from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { DetailTabs } from '#components/list-detail';
import type { RowAction } from '#components/row-actions';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#components/ui/sheet';

import type { OrgPersonRef, OrgUnitRow } from '../model.js';
import { UnitLog } from '../overview/index.js';
import { UnitMembers } from '../unit-members.js';
import { UnitMenu } from '../unit-menu.js';
import { AddPeople } from './add.js';
import type { GridUnit } from './data.js';
import { iconOfUnit, toneOfUnit, useOrgScreen } from './model.js';
import { UnitOverviewBody } from './overview.js';

export type UnitTab = 'overview' | 'members';

export interface UnitPaneProps {
  /** The unit as the cards read it; absent for an archived one. */
  readonly unit: GridUnit | undefined;
  /** The unit as the tree screen reads it: what the Nhân sự table and the actions need. */
  readonly row: OrgUnitRow | undefined;
  readonly menu: readonly RowAction[];
  readonly canEdit: boolean;
  readonly tab: UnitTab;
  readonly onTab: (tab: UnitTab) => void;
  readonly logOpen: boolean;
  readonly onLog: (open: boolean) => void;
  readonly params: URLSearchParams;
  readonly go: (patch: Record<string, string | null>) => void;
  readonly onSelect: (unitId: string) => void;
  readonly onPerson: (person: OrgPersonRef) => void;
  readonly onChanged: () => void;
  readonly onEdit: () => void;
  readonly onRestore: () => void;
  readonly onAddTeam: () => void;
  /** A phone shows the unit as a screen of its own: a bar with the way back, two buttons at the foot. */
  readonly onBack?: () => void;
  readonly busy: boolean;
}

export function UnitPane({
  unit,
  row,
  menu,
  canEdit,
  tab,
  onTab,
  logOpen,
  onLog,
  params,
  go,
  onSelect,
  onPerson,
  onChanged,
  onEdit,
  onRestore,
  onAddTeam,
  onBack,
  busy,
}: UnitPaneProps): ReactElement {
  const { t } = useTranslation();
  const { grid } = useOrgScreen();
  const title = unit?.title ?? row?.title ?? '';
  const id = unit?.id ?? row?.id ?? '';
  const archived = !unit && row && !row.active;
  const tabs: UnitTab[] = archived ? ['members'] : ['overview', 'members'];
  const shown = tabs.includes(tab) ? tab : tabs[0];
  const phone = Boolean(onBack);
  const hasTeams = Boolean(
    row && grid.units.some((other) => other.parentId === id),
  );

  const tile = (
    <IconTile
      icon={unit ? iconOfUnit(grid.units, unit.id) : ArchiveIcon}
      tone={unit ? toneOfUnit(grid.units, unit.id) : 'slate'}
      size={40}
      className={
        phone ? 'size-11 [&_svg]:size-[22px]' : 'size-11 [&_svg]:size-[22px]'
      }
    />
  );
  const code = (
    <code className='rounded-md bg-muted px-1.5 py-0.5 font-mono text-[13px] font-semibold text-muted-foreground'>
      {id}
    </code>
  );
  const more = (
    <UnitMenu
      label={t('orgGrid.moreOf', { unit: title })}
      actions={[
        ...menu,
        {
          key: 'log',
          label: t('orgGrid.log'),
          onClick: () => onLog(true),
        },
      ]}
      note={canEdit ? undefined : t('org.readOnly.hint')}
      icon={<EllipsisIcon />}
      variant='outline'
      className='size-8 !border-border !text-foreground pointer-coarse:size-11'
    />
  );

  return (
    <section
      aria-label={title}
      className={cn(
        'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-card',
        !phone && 'rounded-[14px] border',
      )}
    >
      <div
        className={cn(
          'flex shrink-0 items-center gap-3 px-4 pt-3.5 pb-2.5',
          phone && 'pb-1.5',
        )}
      >
        {phone ? (
          <Button
            variant='ghost'
            size='icon'
            className='-ml-2 size-11 shrink-0'
            aria-label={t('orgGrid.back')}
            onClick={onBack}
          >
            <ArrowLeftIcon aria-hidden />
          </Button>
        ) : null}
        {tile}
        <h2 className='flex min-w-0 flex-1 items-center gap-2.5 text-xl font-semibold'>
          <span className={phone ? 'line-clamp-2 leading-tight' : 'truncate'}>
            {title}
          </span>
          {phone ? null : code}
          {phone ? code : null}
          {archived ? (
            <StatusBadge tone='neutral' size='sm'>
              {t('org.status.archived')}
            </StatusBadge>
          ) : null}
        </h2>
        {phone ? (
          more
        ) : (
          <>
            {archived && canEdit ? (
              <Button
                variant='outline'
                className='shrink-0 !border-border !text-foreground'
                disabled={busy}
                onClick={onRestore}
              >
                {t('org.actions.restore')}
              </Button>
            ) : null}
            {unit && canEdit ? (
              <Button
                variant='outline'
                className='shrink-0 !border-border !text-foreground'
                onClick={onEdit}
              >
                <PencilIcon aria-hidden />
                {t('orgGrid.overview.edit')}
              </Button>
            ) : null}
            {more}
          </>
        )}
      </div>
      <div className='shrink-0 border-b px-4 [&_[role=tab]]:text-[15px] [&_[role=tab][aria-selected=true]]:font-semibold [&_[role=tab][aria-selected=true]]:text-foreground'>
        <DetailTabs
          label={title}
          value={shown}
          onChange={(next) => onTab(next as UnitTab)}
          tabs={tabs.map((value) => ({
            value,
            label: t(`orgGrid.tab.${value}`),
          }))}
        />
      </div>
      <div
        data-slot='tab-body'
        className={cn(
          'min-h-0 flex-1 overflow-y-auto overscroll-contain',
          shown === 'overview' && 'p-4',
        )}
      >
        {shown === 'members' && row ? (
          <UnitMembers
            key={row.id}
            unit={row}
            canEdit={canEdit}
            hasSubUnits={hasTeams}
            params={params}
            go={go}
            onSelect={onSelect}
            onPerson={onPerson}
            onChanged={onChanged}
          />
        ) : unit ? (
          <UnitOverviewBody
            unit={unit}
            onSelect={onSelect}
            onAddTeam={onAddTeam}
          />
        ) : null}
      </div>
      {phone && unit && canEdit ? (
        <footer className='flex shrink-0 gap-2 border-t bg-card px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]'>
          <Button
            variant='outline'
            className='h-11 flex-1 !border-primary !text-primary'
            onClick={onAddTeam}
          >
            <GitBranchIcon aria-hidden />
            {t('orgGrid.addSub')}
          </Button>
          <AddPeople
            unitId={unit.id}
            className='h-11 flex-1 justify-center rounded-lg bg-primary text-primary-foreground hover:bg-primary/90'
          >
            <UserPlusIcon aria-hidden className='size-4' />
            {t('orgGrid.addPerson')}
          </AddPeople>
        </footer>
      ) : null}
      <Sheet open={logOpen} onOpenChange={onLog}>
        <SheetContent
          side={phone ? 'bottom' : 'right'}
          className={cn(
            'gap-0 p-0',
            phone
              ? 'h-[92dvh] rounded-t-2xl'
              : 'w-[min(44rem,100vw)] max-w-none sm:max-w-none',
          )}
        >
          <SheetHeader className='shrink-0 border-b pr-12'>
            <SheetTitle>{t('orgGrid.log')}</SheetTitle>
            <SheetDescription>{title}</SheetDescription>
          </SheetHeader>
          {logOpen && id ? (
            <div className='flex min-h-0 flex-1 flex-col'>
              <UnitLog
                key={id}
                unitId={id}
                hasSubUnits={hasTeams}
                params={params}
                go={go}
                onSelect={(next) => {
                  onLog(false);
                  onSelect(next);
                }}
              />
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </section>
  );
}
