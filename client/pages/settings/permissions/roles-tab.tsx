import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { ShieldCheck, ShieldPlus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import {
  DataTableConditionFilter,
  matchesConditions,
  type DataTableFilterField,
  type FilterCondition,
} from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { AvatarStack } from '#components/person-avatar';
import { RowActions } from '#components/row-actions';
import { Button } from '#components/ui/button';
import { ScrollTabs } from '#components/scroll-tabs';
import { Alert, AlertDescription } from '#components/ui/alert';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { Tabs, TabsContent } from '#components/ui/tabs';
import { useTableFilterUrlState } from '#hooks/use-table-url-state';

import { useRolePermission, useSettingsData } from '../hooks.js';
import { SettingsError, SettingsLoading } from '../shared.js';
import { AssigneesPanel } from './assignees-panel.js';
import {
  useAdminItems,
  rolePath,
  roleTone,
  useCatalog,
  useRoles,
  useTitle,
} from './data.js';
import type { PageControls } from './index.js';
import { MatrixEditor } from './matrix-editor.js';
import type { RoleAssignments, RoleDetail, RoleSummary } from './model.js';
import { RoleDeleteDialog } from './role-delete-dialog.js';
import { RoleInfoDialog } from './role-info-dialog.js';
import { PrivilegedLabel, RoleNav } from './role-nav.js';
import { PermissionHistory } from './trail.js';
import { useMediaQuery } from '../organization/use-media-query.js';

const SUBS = ['permissions', 'assignees', 'history'] as const;

/** What the two presets of an older link stand for now (the owner dropped presets on 2026-11-22). */
const LEGACY_PRESETS: Readonly<Record<string, readonly FilterCondition[]>> = {
  unassigned: [{ field: 'holders', op: 'eq', value: '0' }],
  privileged: [{ field: 'privileged', op: 'eq', value: true }],
};

/** Vai trò (permissions.md, mục 4): pick a role, then its permissions, who holds it, and its history. */
export function RolesTab({
  params,
  go,
  safeGo,
  onDirty,
  registerDiscard,
  rolesRevision,
}: PageControls & {
  readonly rolesRevision: number;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const title = useTitle();
  const canCreate = useRolePermission('create');
  const canUpdate = useRolePermission('update');
  const canDelete = useRolePermission('delete');
  const canAssign = useRolePermission('assign');
  // Only a system administrator assigns a role that skips every check (access-redesign.md, "Tab Người nhận").
  const viewerUnrestricted = useCan('unrestricted').can;
  const roles = useRoles();
  const catalog = useCatalog();
  const admin = useAdminItems();
  const reloadRoles = roles.reload;
  const firstRevisionRef = useRef(rolesRevision);
  useEffect(() => {
    if (rolesRevision !== firstRevisionRef.current) reloadRoles();
  }, [rolesRevision, reloadRoles]);

  const list = roles.data?.data;
  const requested = params.get('role');
  // The two figures an administrator acted on, roles nobody holds and roles that bypass every check (F16), are fields
  // of the role list's Filter menu now (docs/design/table.md, "Số liệu trên trang danh sách" and "Lọc nâng cao",
  // 2026-11-22); each role says both on its row. A change drops the picked role, so the first role shown is picked.
  const fields = useMemo<DataTableFilterField[]>(
    () => [
      {
        name: 'holders',
        label: t('permissionAdmin.filters.holders'),
        kind: 'integer',
        operators: ['eq', 'gt', 'gte', 'lt', 'lte'],
      },
      {
        name: 'privileged',
        label: t('permissionAdmin.filters.privileged'),
        kind: 'boolean',
      },
    ],
    [t],
  );
  const filter = useTableFilterUrlState({
    fields,
    resetKeys: ['role', 'sub'],
    legacyPresets: { conditions: LEGACY_PRESETS },
  });
  // The list beside the detail from 1280px holds the filter; below it, the role picker's row does. One of them only,
  // so the page has one "Filter" button.
  const wide = useMediaQuery('(min-width: 1280px)');
  const matches = (item: RoleSummary) =>
    matchesConditions(filter.conditions, fields, (name) =>
      name === 'holders' ? item.recipientCount : item.unrestricted,
    );
  const firstShown = list?.find(matches);
  const selected =
    list?.find((role) => role.key === requested) ??
    (requested ? undefined : firstShown);
  const missing = Boolean(list && requested && !selected);
  const detail = useSettingsData<{ data: RoleDetail }>(
    selected ? rolePath(selected.key) : 'erp/permissions/roles/-',
    { active: Boolean(selected) },
  );
  // Who holds the role, for the header's avatars (review D16); the Assignees tab loads the same list.
  const holders = useSettingsData<{ data: RoleAssignments }>(
    selected
      ? `${rolePath(selected.key)}/assignments`
      : 'erp/permissions/roles/-',
    { active: Boolean(selected) },
  );
  const role =
    selected && detail.data?.data.key === selected.key
      ? detail.data.data
      : undefined;
  const sub = SUBS.find((item) => item === params.get('sub')) ?? 'permissions';
  const adminItems = admin.items;

  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState(false);
  const selectRef = useRef<HTMLButtonElement>(null);

  const openCreate = (copy?: string) =>
    void navigate({
      pathname: 'roles/new',
      search: (() => {
        const next = new URLSearchParams(params);
        if (copy) next.set('copy', copy);
        else next.delete('copy');
        return `?${next.toString()}`;
      })(),
    });

  const error = roles.error ?? catalog.error;
  if (error) return <SettingsError error={error} retry={roles.reload} />;
  if (!list || !catalog.data) return <SettingsLoading />;
  // The empty state repeats the header's "Vai trò mới" where the eye already is (acceptance review 2026-11-21).
  if (!list.length)
    return (
      <EmptyState
        icon={ShieldCheck}
        tone='violet'
        title={t('permissionAdmin.role.emptyTitle')}
        description={t('permissionAdmin.role.emptyDescription')}
        action={
          canCreate ? (
            <Button onClick={() => openCreate()}>
              <ShieldPlus />
              {t('permissionAdmin.role.create')}
            </Button>
          ) : undefined
        }
      />
    );

  const shown = list.filter(matches);
  const roleFilter = (
    <DataTableConditionFilter
      conditions={{
        fields,
        value: filter.conditions,
        onChange: filter.setConditions,
      }}
    />
  );
  const items = shown.map((item) => ({
    value: item.key,
    label: title(item.title, item.key),
  }));
  const select = (key: string) => go({ role: key, sub: undefined });
  const name = selected ? title(selected.title, selected.key) : '';
  const holderList =
    selected && holders.data
      ? (holders.data.data?.recipients ?? []).map((person) => ({
          id: person.userId,
          name: person.name,
        }))
      : [];

  return (
    <div className='grid gap-6 xl:grid-cols-[18rem_minmax(0,1fr)]'>
      <aside className='hidden xl:block'>
        <RoleNav
          roles={shown}
          selected={selected?.key}
          title={(item) => title(item.title, item.key)}
          onSelect={select}
          filter={wide ? roleFilter : null}
        />
      </aside>
      <div className='flex min-w-0 flex-col gap-4'>
        {/* A phone has no room for the list beside the detail: the role is picked here, the detail stays below. */}
        <div className='flex flex-col gap-2 xl:hidden'>
          <div className='flex flex-wrap items-center gap-1.5 pointer-coarse:gap-y-4'>
            <div className='min-w-0 flex-1 basis-40'>
              <Select
                items={items}
                value={selected?.key ?? null}
                onValueChange={(next) => {
                  if (next) select(String(next));
                }}
              >
                <SelectTrigger
                  ref={selectRef}
                  className='w-full xl:hidden'
                  aria-label={t('permissionAdmin.role.select')}
                >
                  <SelectValue placeholder={t('permissionAdmin.role.select')} />
                </SelectTrigger>
                <SelectContent>
                  {items.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            {wide ? null : roleFilter}
          </div>
        </div>

        {missing ? (
          <Alert variant='destructive'>
            <AlertDescription>
              {t('permissionAdmin.errors.ROLE_NOT_FOUND')}
            </AlertDescription>
          </Alert>
        ) : null}

        {selected ? (
          <>
            <header className='flex items-start gap-3'>
              <IconTile
                icon={ShieldCheck}
                tone={roleTone(selected)}
                size={40}
              />
              <div className='flex min-w-0 flex-1 flex-col gap-1'>
                <div className='flex flex-wrap items-center gap-2'>
                  <h2 className='text-lg font-semibold break-words'>{name}</h2>
                  {selected.unrestricted ? <PrivilegedLabel /> : null}
                </div>
                <p className='text-sm text-muted-foreground'>
                  {selected.description ??
                    t('permissionAdmin.role.noDescription')}
                </p>
                {selected.unrestricted ? (
                  <p className='text-sm text-muted-foreground'>
                    {t('permissionAdmin.role.privilegedHint')}
                  </p>
                ) : null}
                <div className='flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground'>
                  <span>
                    {t('permissionAdmin.role.code', { key: selected.key })}
                  </span>
                  {selected.unrestricted ? (
                    <span>{t('permissionAdmin.role.allPermissions')}</span>
                  ) : role ? (
                    <span>
                      {t('permissionAdmin.role.permissionCount', {
                        count: permissionCount(role),
                      })}
                    </span>
                  ) : null}
                  {holderList.length ? (
                    <span className='flex items-center gap-2'>
                      <AvatarStack
                        people={holderList}
                        label={t('permissionAdmin.role.holdersOf', { name })}
                      />
                      {t('permissionAdmin.role.peopleCount', {
                        count:
                          holders.data?.data?.recipientCount ??
                          holderList.length,
                      })}
                    </span>
                  ) : holders.data ? (
                    <span>{t('permissionAdmin.role.noHolders')}</span>
                  ) : null}
                </div>
              </div>
              <RowActions
                label={t('settings.actionsFor', { name })}
                actions={[
                  canUpdate &&
                    selected.editable &&
                    !selected.unrestricted &&
                    role && {
                      key: 'edit',
                      label: t('permissionAdmin.role.edit'),
                      onClick: () => setEditing(true),
                    },
                  canCreate &&
                    !selected.unrestricted && {
                      key: 'copy',
                      label: t('permissionAdmin.role.copy'),
                      onClick: () => openCreate(selected.key),
                    },
                  canDelete &&
                    selected.deletable && {
                      key: 'delete',
                      label: t('permissionAdmin.role.delete'),
                      destructive: true,
                      onClick: () => setDeleting(true),
                    },
                ]}
              />
            </header>
            <Tabs
              value={sub}
              onValueChange={(next) =>
                go({ sub: next === 'permissions' ? undefined : String(next) })
              }
            >
              <ScrollTabs
                label={name}
                value={sub}
                tabs={SUBS.map((item) => ({
                  value: item,
                  label: t(`permissionAdmin.role.sub.${item}`),
                  count:
                    // People who receive the role, each once (access-redesign.md, "Đếm người").
                    item === 'assignees'
                      ? holders.data?.data?.recipientCount
                      : undefined,
                }))}
              />
              <TabsContent value='permissions' className='pt-4'>
                {sub !== 'permissions' ? null : detail.error ? (
                  <SettingsError error={detail.error} retry={detail.reload} />
                ) : !role ? (
                  <SettingsLoading />
                ) : (
                  <MatrixEditor
                    key={`${role.key}:${role.revision ?? ''}`}
                    catalog={catalog.data.data}
                    role={role}
                    adminItems={adminItems}
                    canEdit={canUpdate && role.editable && !role.unrestricted}
                    params={params}
                    safeGo={safeGo}
                    onDirty={onDirty}
                    registerDiscard={registerDiscard}
                    onReload={detail.reload}
                    onSaved={(saved) => {
                      detail.replaceData({ data: saved });
                      reloadRoles();
                    }}
                  />
                )}
              </TabsContent>
              <TabsContent value='assignees' className='pt-4'>
                {sub === 'assignees' ? (
                  <AssigneesPanel
                    key={selected.key}
                    roleKey={selected.key}
                    roleName={name}
                    canAssign={canAssign}
                    locked={
                      selected.unrestricted && !viewerUnrestricted
                        ? t('permissionAdmin.role.privilegedAssign')
                        : undefined
                    }
                    onSaved={() => {
                      reloadRoles();
                      holders.reload();
                    }}
                  />
                ) : null}
              </TabsContent>
              <TabsContent value='history' className='pt-4'>
                {sub === 'history' ? (
                  <PermissionHistory query={{ role: selected.key }} />
                ) : null}
              </TabsContent>
            </Tabs>
            {role && editing ? (
              <RoleInfoDialog
                key={role.revision ?? role.key}
                role={role}
                name={name}
                open
                onClose={() => setEditing(false)}
                onSaved={(saved) => {
                  setEditing(false);
                  detail.replaceData({ data: saved });
                  reloadRoles();
                }}
              />
            ) : null}
            <RoleDeleteDialog
              key={selected.key}
              roleKey={selected.key}
              name={name}
              open={deleting}
              onClose={() => setDeleting(false)}
              onDeleted={() => {
                setDeleting(false);
                go({ role: undefined, sub: undefined }, true);
                reloadRoles();
                selectRef.current?.focus();
              }}
            />
          </>
        ) : shown.length === 0 ? (
          <EmptyState
            variant='filtered'
            icon={ShieldCheck}
            tone='violet'
            description={t('permissionAdmin.role.filteredEmpty')}
            onClearFilters={() => filter.setConditions([])}
          />
        ) : null}
      </div>
    </div>
  );
}

/** Actions the role grants: every document action and every administration action, counted once each. */
function permissionCount(role: RoleDetail): number {
  return (
    Object.values(role.matrix.documents).reduce(
      (sum, type) => sum + type.actions.length,
      0,
    ) + role.matrix.admin.reduce((sum, item) => sum + item.actions.length, 0)
  );
}
