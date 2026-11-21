import { useTranslation } from '@nocobase/i18n/client';
import { ShieldCheck, ShieldPlus } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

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

import { useRolePermission, useSettingsData } from '../hooks.js';
import { SettingsError, SettingsLoading } from '../shared.js';
import { AssigneesPanel } from './assignees-panel.js';
import {
  useAdminItems,
  rolePath,
  roleTone,
  useAdminLabel,
  useCatalog,
  useRoles,
  useTitle,
} from './data.js';
import type { PageControls } from './index.js';
import { MatrixEditor } from './matrix-editor.js';
import type { RoleAssignments, RoleDetail } from './model.js';
import { RoleDeleteDialog } from './role-delete-dialog.js';
import { RoleInfoDialog } from './role-info-dialog.js';
import { PrivilegedLabel, RoleNav } from './role-nav.js';
import { TrailList } from './trail.js';

const SUBS = ['permissions', 'assignees', 'history'] as const;

/** Vai trò (permissions.md, mục 4): pick a role, then its permissions, who holds it, and its history. */
export function RolesTab({
  params,
  go,
  safeGo,
  onDirty,
  registerDiscard,
  rolesRevision,
  onRolesChanged,
}: PageControls & {
  readonly rolesRevision: number;
  readonly onRolesChanged: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const title = useTitle();
  const canCreate = useRolePermission('create');
  const canUpdate = useRolePermission('update');
  const canDelete = useRolePermission('delete');
  const canAssign = useRolePermission('assign');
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
  const filter = params.get('roleFilter');
  const firstShown = list?.find((item) =>
    filter === 'unassigned'
      ? item.assignments === 0
      : filter === 'privileged'
        ? item.unrestricted
        : true,
  );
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
  const adminLabel = useAdminLabel(adminItems);
  const typeTitle = useMemo(() => {
    const types = new Map(
      (catalog.data?.data.types ?? []).map((type) => [type.key, type.title]),
    );
    return (key: string) => {
      const value = types.get(key);
      return value ? t(value, { defaultValue: value }) : key;
    };
  }, [catalog.data, t]);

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

  const roleFilter = params.get('roleFilter');
  const shown = list.filter((item) =>
    roleFilter === 'unassigned'
      ? item.assignments === 0
      : roleFilter === 'privileged'
        ? item.unrestricted
        : true,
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
        />
      </aside>
      <div className='flex min-w-0 flex-col gap-4'>
        {/* A phone has no room for the list beside the detail: the role is picked here, the detail stays below. */}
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
                    item === 'assignees' ? selected.assignments : undefined,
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
                    canAssign={canAssign && !selected.unrestricted}
                    onDirty={onDirty}
                    registerDiscard={registerDiscard}
                    onSaved={() => {
                      reloadRoles();
                      onRolesChanged();
                      holders.reload();
                    }}
                  />
                ) : null}
              </TabsContent>
              <TabsContent value='history' className='pt-4'>
                {sub === 'history' ? (
                  <TrailList
                    query={{ role: selected.key }}
                    typeTitle={typeTitle}
                    adminLabel={adminLabel}
                  />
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
                  onRolesChanged();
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
                onRolesChanged();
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
            onClearFilters={() => go({ roleFilter: undefined }, true)}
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
