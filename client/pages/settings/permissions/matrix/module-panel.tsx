import { useTranslation } from '@nocobase/i18n/client';
import { TriangleAlert, Users } from 'lucide-react';
import type { ReactElement } from 'react';

import { Button } from '#components/ui/button';

import type { DataScope, GroupLevel, TypeAccess } from '../model.js';
import {
  COLUMNS,
  levelOf,
  lockOf,
  PRESETS,
  type MatrixModule,
  type Preset,
} from './modules.js';
import { ActionToggle, LevelSwatch, Segmented } from './parts.js';
import { moduleUse, type RoleUsageData } from './risk-suggestion.js';

const COLUMN_ORDER = new Map(
  COLUMNS.map((column, index) => [column.key, index]),
);

export interface ModulePanelProps {
  readonly module: MatrixModule;
  readonly access: TypeAccess;
  readonly editing: boolean;
  readonly onToggle?: (action: string) => void;
  readonly onScope?: (scope: DataScope) => void;
  readonly onGroup?: (group: string, level: GroupLevel | 'hidden') => void;
  readonly onPreset?: (preset: Preset) => void;
  /** "Xem mọi vai trò trên module này" (mục 7); left out while a draft would be lost. */
  readonly onByModule?: () => void;
  /** "từ vai trò …" on a profile. */
  readonly sources?: readonly string[];
  /** M5, the role's use of the traced risk actions (`roleUsage`): the block "Ai dùng gần đây". */
  readonly usage?: RoleUsageData;
  /** "Bỏ quyền này" on an action nobody used; left out while editing, where the toggle does it. */
  readonly onRemoveUnused?: (action: string) => void;
}

/** The body of a module's DetailDrawer, the same in Lưới and Tổng quan, read-only until "Sửa quyền". */
export function ModulePanel({
  module,
  access,
  editing,
  onToggle,
  onScope,
  onGroup,
  onPreset,
  onByModule,
  sources,
  usage,
  onRemoveUnused,
}: ModulePanelProps): ReactElement {
  const { t } = useTranslation();
  const standard = module.actions
    .filter((action) => action.column)
    .sort(
      (a, b) =>
        (COLUMN_ORDER.get(a.column!) ?? 0) - (COLUMN_ORDER.get(b.column!) ?? 0),
    );
  const own = module.actions.filter((action) => !action.column);
  const hasView = access.actions.includes('view');
  const level = levelOf(module, access);
  const use = moduleUse(module, access.actions, usage);
  const toggle = (name: string) => {
    const on = access.actions.includes(name);
    const lock = on ? undefined : lockOf(module, access, name);
    return (
      <ActionToggle
        key={name}
        label={module.actions.find((action) => action.name === name)!.title}
        on={on}
        risk={Boolean(
          module.actions.find((action) => action.name === name)?.highRisk,
        )}
        disabled={!editing || Boolean(lock)}
        title={lock ? t(lock) : undefined}
        onToggle={() => onToggle?.(name)}
      />
    );
  };
  return (
    <div className='flex flex-col gap-4'>
      <p className='flex items-center gap-2 text-sm'>
        <LevelSwatch level={level} />
        {t(`permissionMatrix.levels.${level}`)}
      </p>
      {!editing && onToggle ? (
        <p className='text-xs text-muted-foreground'>
          {t('permissionMatrix.panel.readOnly')}
        </p>
      ) : null}
      {sources?.length ? (
        <p className='text-xs text-muted-foreground'>
          {t('permissionMatrix.panel.sources', { roles: sources.join(', ') })}
        </p>
      ) : null}
      {editing && onPreset ? (
        <section className='flex flex-col gap-1.5'>
          <h3 className='text-xs font-medium text-muted-foreground'>
            {t('permissionMatrix.panel.presets')}
          </h3>
          <div className='flex flex-wrap gap-1.5'>
            {PRESETS.map((preset) => (
              <Button
                key={preset}
                variant='outline'
                size='sm'
                className='pointer-coarse:h-10'
                onClick={() => onPreset(preset)}
              >
                {t(`permissionMatrix.presets.${preset}`)}
              </Button>
            ))}
          </div>
        </section>
      ) : null}
      {standard.length ? (
        <section className='flex flex-col gap-1.5'>
          <h3 className='text-xs font-medium text-muted-foreground'>
            {t('permissionMatrix.panel.standard')}
          </h3>
          <div className='flex flex-wrap gap-1.5'>
            {standard.map((action) => toggle(action.name))}
          </div>
        </section>
      ) : null}
      {own.length ? (
        <section className='flex flex-col gap-1.5'>
          <h3 className='text-xs font-medium text-muted-foreground'>
            {t('permissionMatrix.panel.own', { module: module.title })}
          </h3>
          <div className='flex flex-wrap gap-1.5'>
            {own.map((action) => toggle(action.name))}
          </div>
        </section>
      ) : null}
      {module.scopes.length ? (
        <section className='flex flex-col gap-1.5'>
          <h3 className='text-xs font-medium text-muted-foreground'>
            {t('permissionMatrix.columns.scope')}
            {!access.scope ? (
              <span className='font-normal'>
                {' '}
                {t('permissionMatrix.panel.scopeNeedsAction')}
              </span>
            ) : null}
          </h3>
          <Segmented<DataScope>
            label={t('permissionMatrix.columns.scope')}
            value={access.scope ?? undefined}
            disabled={!editing || !access.scope}
            options={module.scopes.map((scope) => ({
              value: scope,
              label: t(`docs.scopes.${scope.slice(4)}`),
            }))}
            onChange={(scope) => onScope?.(scope)}
          />
        </section>
      ) : null}
      {module.groups.length ? (
        <section className='flex flex-col gap-1.5'>
          <h3 className='text-xs font-medium text-muted-foreground'>
            {t('permissionMatrix.columns.groups')}
            {!hasView ? (
              <span className='font-normal'>
                {' '}
                {t('permissionMatrix.panel.groupsNeedView')}
              </span>
            ) : null}
          </h3>
          <ul className='flex flex-col gap-2'>
            {module.groups.map((group) => (
              <li
                key={group.key}
                className='flex flex-wrap items-center justify-between gap-2'
              >
                <span className='inline-flex min-w-0 items-center gap-1 text-sm'>
                  {group.title}
                  {group.highRisk ? (
                    <TriangleAlert
                      aria-label={t('permissionMatrix.legend.risk')}
                      className='size-3.5 text-(--status-warning)'
                    />
                  ) : null}
                </span>
                <Segmented<GroupLevel | 'hidden'>
                  label={group.title}
                  value={access.groups[group.key] ?? 'hidden'}
                  disabled={!editing || !hasView}
                  options={(['hidden', 'view', 'edit'] as const).map(
                    (level) => ({
                      value: level,
                      label: t(`docs.groupLevels.${level}`),
                    }),
                  )}
                  onChange={(level) => onGroup?.(group.key, level)}
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {use.length ? (
        <section
          data-slot='module-recent-use'
          className='flex flex-col gap-1.5'
        >
          <h3 className='text-xs font-medium text-muted-foreground'>
            {t('permissionMatrix.panel.recentUse')}
          </h3>
          <ul className='flex flex-col divide-y rounded-lg border text-sm'>
            {use.map((item) => (
              <li
                key={item.action}
                className='flex flex-wrap items-center justify-between gap-2 px-3 py-2'
              >
                <span>
                  <strong className='font-medium'>{item.actionTitle}</strong>{' '}
                  <span className='text-muted-foreground'>
                    {item.count
                      ? t('permissionMatrix.panel.usedTimes', {
                          count: item.count,
                          days: usage?.days ?? 30,
                        })
                      : t('permissionMatrix.panel.neverUsed', {
                          days: usage?.days ?? 30,
                        })}
                  </span>
                </span>
                {!item.count && !editing && onRemoveUnused ? (
                  <Button
                    variant='outline'
                    size='sm'
                    className='pointer-coarse:h-10'
                    onClick={() => onRemoveUnused(item.action)}
                  >
                    {t('permissionAdmin.riskHint.remove')}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {onByModule ? (
        <Button
          variant='link'
          size='sm'
          className='self-start px-0'
          onClick={onByModule}
        >
          <Users aria-hidden />
          {t('permissionMatrix.panel.byModule')}
        </Button>
      ) : null}
    </div>
  );
}
