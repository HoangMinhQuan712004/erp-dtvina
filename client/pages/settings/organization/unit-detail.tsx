import { useTranslation } from '@nocobase/i18n/client';
import {
  ArchiveIcon,
  Building2Icon,
  ChevronRightIcon,
  InfoIcon,
  WorkflowIcon,
} from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import {
  DetailHeader,
  DetailPane,
  DetailTabs,
  EmptyLine,
  TabBody,
  useListDetail,
} from '#components/list-detail';
import { IconTile } from '#components/icon-tile';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';

import { RoleChips, useUnitRoles } from './detail-parts.js';
import {
  ancestorsOf,
  subtreeOf,
  type DetailTab,
  type OrgPersonRef,
  type OrgTree,
  type OrgUnitRow,
  unitTone,
} from './model.js';
import {
  UnitChildren,
  UnitIntake,
  UnitLog,
  UnitOverview,
  type OverviewGo,
} from './overview/index.js';
import type { UnitActions } from './unit-actions.js';
import { UnitMembers } from './unit-members.js';
import { UnitMenu } from './unit-menu.js';

/**
 * The tabs a unit shows: Đơn vị con only for a unit with sub-units (organization-ui.md, "Đầu chi tiết"), and Nhật ký
 * last, as every audited record's (components.md, "A record's change log is its own Nhật ký tab").
 */
function unitTabs(tree: OrgTree, unit: OrgUnitRow): DetailTab[] {
  const hasChildren = (tree.children.get(unit.id) ?? []).length > 0;
  return hasChildren
    ? ['overview', 'members', 'children', 'work', 'log']
    : ['overview', 'members', 'work', 'log'];
}

/**
 * The selected unit (organization-ui.md, mục 5 "Đầu chi tiết"): a 32px tile, the name, "Đã lưu trữ" or "Hết hiệu lực"
 * when a unit above is archived, Khôi phục for an archived unit, "Sơ đồ" (in ⋯ on a phone so the name keeps its room),
 * ⓘ (code, full path, the roles the unit gives) and ⋯; under the name the code and the chain above it, each level a
 * link. Up to five tabs, the open one kept in the address and kept across units.
 */
export function UnitDetail({
  unit,
  tree,
  units,
  tab,
  onTab,
  onSelect,
  canEdit,
  actions,
  onChart,
  onPerson,
  onGo,
  params,
  go,
  onBack,
  reload,
}: {
  readonly unit: OrgUnitRow;
  readonly tree: OrgTree;
  readonly units: readonly OrgUnitRow[];
  readonly tab: DetailTab;
  readonly onTab: (tab: DetailTab) => void;
  readonly onSelect: (unitId: string) => void;
  readonly canEdit: boolean;
  readonly actions: UnitActions;
  readonly onChart: (unitId: string) => void;
  readonly onPerson: (person: OrgPersonRef) => void;
  readonly onGo: (go: OverviewGo) => void;
  readonly params: URLSearchParams;
  readonly go: (patch: Record<string, string | null>) => void;
  /** A phone shows the tree and the unit as two screens; this returns to the tree. */
  readonly onBack?: () => void;
  readonly reload: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { width } = useListDetail();
  const tone = unitTone(tree, unit.id);
  const tabs = unitTabs(tree, unit);
  const shown = tabs.includes(tab) ? tab : 'overview';
  const children = tree.children.get(unit.id) ?? [];
  const ancestors = ancestorsOf(tree, unit.id).reverse();
  const phone = width === 'phone';

  const badge = !unit.active ? (
    <StatusBadge tone='neutral' size='sm'>
      {t('org.status.archived')}
    </StatusBadge>
  ) : !unit.effective ? (
    <StatusBadge tone='neutral' size='sm' title={t('org.head.offHint')}>
      {t('org.head.off')}
    </StatusBadge>
  ) : (
    <StatusBadge tone='success' size='sm'>
      {t('org.status.active')}
    </StatusBadge>
  );

  const description = (
    // The path wraps rather than being cut (components.md, "Responsive check"): three levels fit on a phone in two lines.
    <span className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5'>
      <code className='shrink-0 font-mono text-xs'>{unit.id}</code>
      <nav
        aria-label={t('org.detail.path')}
        className='flex min-w-0 flex-wrap items-center gap-0.5'
      >
        {ancestors.length ? (
          ancestors.map((id, index) => (
            <span key={id} className='inline-flex min-w-0 items-center gap-0.5'>
              {index > 0 ? (
                <ChevronRightIcon aria-hidden className='size-3 shrink-0' />
              ) : null}
              <button
                type='button'
                className='text-left break-words underline-offset-4 hover:text-foreground hover:underline'
                onClick={() => onSelect(id)}
              >
                {tree.byId.get(id)?.title ?? id}
              </button>
            </span>
          ))
        ) : (
          <span>{t('org.head.topLevel')}</span>
        )}
      </nav>
    </span>
  );

  let body: ReactNode;
  if (shown === 'members')
    body = (
      <UnitMembers
        key={unit.id}
        unit={unit}
        canEdit={canEdit}
        hasSubUnits={children.length > 0}
        params={params}
        go={go}
        onSelect={onSelect}
        onPerson={onPerson}
        onChanged={reload}
      />
    );
  else if (shown === 'children')
    body = (
      <TabBody>
        <UnitChildren
          unit={unit}
          units={units}
          canEdit={canEdit}
          params={params}
          go={go}
          onSelect={onSelect}
          onMove={(ids) =>
            actions.pickParent(
              ids
                .map((id) => tree.byId.get(id))
                .filter((row): row is OrgUnitRow => row !== undefined),
            )
          }
          onArchive={(ids) =>
            actions.archive(
              ids
                .map((id) => tree.byId.get(id))
                .filter((row): row is OrgUnitRow => row !== undefined),
            )
          }
          onCreate={(parentId) => actions.create(parentId)}
        />
      </TabBody>
    );
  else if (shown === 'log')
    body = (
      <UnitLog
        key={unit.id}
        unitId={unit.id}
        hasSubUnits={children.length > 0}
        params={params}
        go={go}
        onSelect={onSelect}
      />
    );
  else if (shown === 'work')
    body = (
      <TabBody>
        <UnitIntake
          key={unit.id}
          unitId={unit.id}
          unitTitle={unit.title}
          canEdit={canEdit && unit.active}
        />
      </TabBody>
    );
  else
    body = (
      <TabBody>
        <UnitOverview
          key={unit.id}
          unitId={unit.id}
          canEdit={canEdit}
          // The block's colour, as the header's tile: the overview alone knows only a top-level unit's stored one.
          tone={tone}
          branch={subtreeOf(tree, unit.id)}
          onEdit={actions.edit}
          onGo={onGo}
          onSelect={onSelect}
          onPerson={(userId) => onPerson({ id: userId })}
        />
      </TabBody>
    );

  return (
    <DetailPane label={unit.title}>
      <DetailHeader
        kind={t('recordKind.unit')}
        facts={[
          { label: t('org.tabs.members'), value: unit.memberCount },
          { label: t('org.tabs.children'), value: children.length },
        ]}
        tile={
          <IconTile
            icon={unit.active ? Building2Icon : ArchiveIcon}
            tone={unit.active ? tone : 'slate'}
            size={32}
          />
        }
        title={unit.title}
        badge={badge}
        description={description}
        switchLabel={t('org.head.switch')}
        back={
          onBack
            ? { label: t('org.detail.backToTree'), onClick: onBack }
            : undefined
        }
        actions={
          <>
            {!unit.active && canEdit ? (
              <Button
                variant='outline'
                size='sm'
                disabled={actions.busy}
                onClick={() => void actions.restore([unit])}
              >
                {t('org.actions.restore')}
              </Button>
            ) : null}
            {phone ? null : (
              <Button
                variant='outline'
                size='sm'
                title={t('org.head.chartHint')}
                onClick={() => onChart(unit.id)}
              >
                <WorkflowIcon />
                {t('org.head.chart')}
              </Button>
            )}
            <UnitInfo unit={unit} tree={tree} />
          </>
        }
        menu={
          <UnitMenu
            label={t('org.actions.menuFor', { name: unit.title })}
            actions={actions.menuFor(unit)}
            note={canEdit ? undefined : t('org.readOnly.hint')}
          />
        }
        tabs={
          <DetailTabs
            label={unit.title}
            value={shown}
            onChange={(next) => onTab(next as DetailTab)}
            tabs={tabs.map((value) => ({
              value,
              label: t(`org.tabs.${value}`),
              count:
                value === 'members'
                  ? unit.memberCount
                  : value === 'children'
                    ? children.length
                    : undefined,
            }))}
          />
        }
      />
      {body}
    </DetailPane>
  );
}

/** ⓘ of the header: the code, the full path and the roles the unit gives (organization-ui.md, "Đầu chi tiết"). */
function UnitInfo({
  unit,
  tree,
}: {
  readonly unit: OrgUnitRow;
  readonly tree: OrgTree;
}): ReactElement {
  const { t } = useTranslation();
  const roles = useUnitRoles(unit.id);
  const path = ancestorsOf(tree, unit.id)
    .reverse()
    .map((id) => ({ id, title: tree.byId.get(id)?.title ?? id }));
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={t('org.head.info')}
            title={t('org.head.info')}
          />
        }
      >
        <InfoIcon />
      </PopoverTrigger>
      <PopoverContent align='end' className='w-80 max-w-[calc(100vw-2rem)]'>
        <dl className='flex flex-col gap-3 text-sm'>
          <div className='flex flex-col gap-0.5'>
            <dt className='text-xs text-muted-foreground'>
              {t('org.form.code')}
            </dt>
            <dd>
              <code className='font-mono'>{unit.id}</code>
              <span className='ml-2 text-xs text-muted-foreground'>
                {t('org.head.codeFixed')}
              </span>
            </dd>
          </div>
          <div className='flex flex-col gap-0.5'>
            <dt className='text-xs text-muted-foreground'>
              {t('org.form.parent')}
            </dt>
            <dd className='flex flex-wrap items-center gap-0.5'>
              {path.length
                ? path.map((level, index) => (
                    <span
                      key={level.id}
                      className='inline-flex items-center gap-0.5'
                    >
                      {index > 0 ? (
                        <ChevronRightIcon
                          aria-hidden
                          className='size-3 text-muted-foreground'
                        />
                      ) : null}
                      {level.title}
                    </span>
                  ))
                : t('org.head.topLevel')}
            </dd>
          </div>
          <div className='flex flex-col gap-1'>
            <dt className='text-xs text-muted-foreground'>
              {t('org.overview.roles')}
            </dt>
            <dd className='flex flex-col gap-1'>
              {roles === undefined ? (
                <span className='text-muted-foreground'>
                  {t('org.picker.loading')}
                </span>
              ) : roles.length ? (
                <RoleChips roles={roles} />
              ) : (
                <EmptyLine>{t('org.overview.noRoles')}</EmptyLine>
              )}
              <span className='text-xs text-muted-foreground'>
                {t('org.head.rolesWhere')}
              </span>
            </dd>
          </div>
        </dl>
      </PopoverContent>
    </Popover>
  );
}
