import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Pencil } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';

import {
  DetailHeader,
  DetailPane,
  DetailSkeleton,
  DetailTabs,
  EmptyLine,
  TabBody,
} from '#components/list-detail';
import { RowActions } from '#components/row-actions';
import { Button } from '#components/ui/button';

import { useRolePermission, useSettingsData } from '../hooks.js';
import {
  clearSubParams,
  rolePath,
  subOf,
  LEGACY_LOG_SUB,
  subsOf,
  type AdminItem,
} from './data.js';
import type { Go, PageControls } from './index.js';
import { RoleHistory } from './log-tab.js';
import { RolePermissions, type PermissionLayout } from './matrix/index.js';
import type { Catalog, RoleDetail, RoleSummary } from './model.js';
import { AssigneesPanel } from './assignees-panel.js';
import { formatDate } from '../user-admin/model.js';
import { RoleDeleteDialog } from './role-delete-dialog.js';
import { RoleInfoDialog } from './role-info-dialog.js';
import { PrivilegedLabel, RoleTile } from './role-nav.js';

/**
 * One role in the detail pane (roles-page-ui.md, mục 5): the head (tile, name, one line of description, ⋯ with Sửa
 * thông tin, Nhân bản, Xoá) and the tabs Quyền, Người nhận with its count, Nhật ký. A role that skips every check has
 * the label "Toàn quyền hệ thống", its one sentence, and no Quyền tab. The tab lives in the address (`sub`).
 */
export function RoleView({
  role: selected,
  name,
  catalog,
  adminItems,
  controls,
  onLayoutChange,
  onRolesChanged,
  onCopy,
  onCreate,
  roleCount,
  onDeleted,
}: {
  readonly role: RoleSummary;
  readonly name: string;
  readonly catalog: Catalog;
  readonly adminItems: readonly AdminItem[];
  readonly controls: PageControls;
  readonly onLayoutChange: (layout: PermissionLayout) => void;
  /** The role list is read again (a count, a name, a tone changed). */
  readonly onRolesChanged: () => void;
  readonly onCopy?: () => void;
  /** "Tạo vai trò" of the hint on a role with nothing (04-vai-tro-moi), and how many roles exist. */
  readonly onCreate?: () => void;
  readonly roleCount?: number;
  readonly onDeleted: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { params, go, safeGo, onDirty, registerDiscard } = controls;
  const canUpdate = useRolePermission('update');
  const canDelete = useRolePermission('delete');
  const canAssign = useRolePermission('assign');
  // Only a system administrator assigns a role that skips every check (access-redesign.md, "Tab Người nhận").
  const viewerUnrestricted = useCan('unrestricted').can;
  const sub = subOf(selected, params.get('sub'));
  const detail = useSettingsData<{ data: RoleDetail }>(rolePath(selected.key));
  const role =
    detail.data?.data.key === selected.key ? detail.data.data : undefined;
  const [deleting, setDeleting] = useState(false);
  const [editing, setEditing] = useState(false);
  // Whether the Quyền tab is in edit mode: the head's "Sửa quyền" shows only while it is not.
  const [editingPermissions, setEditingPermissions] = useState(false);
  // The Quyền tab hands over its "start editing" here, so the head's button needs no address key.
  const startEditRef = useRef<(() => void) | undefined>(undefined);
  const registerEditStart = useCallback((start: (() => void) | undefined) => {
    startEditRef.current = start;
  }, []);

  const goSub: Go = (next) => go({ ...clearSubParams(), ...next });
  // An old link (`sub=history`) shows the Nhật ký tab and its address becomes `sub=log`, filters kept.
  const legacySub = params.get('sub') === LEGACY_LOG_SUB;
  useEffect(() => {
    if (legacySub) go({ sub: 'log' }, true);
  }, [legacySub, go]);

  return (
    <DetailPane label={name}>
      <DetailHeader
        kind={t('recordKind.role')}
        facts={[
          {
            label: t('permissionAdmin.page.sub.assignees'),
            value: selected.recipientCount,
          },
          ...(role?.lastEdit
            ? [
                {
                  label: t('permissionAdmin.role.lastEdit'),
                  value: role.lastEdit.byName
                    ? t('permissionAdmin.role.lastEditBy', {
                        date: formatDate(role.lastEdit.at, language),
                        name: role.lastEdit.byName,
                      })
                    : formatDate(role.lastEdit.at, language),
                },
              ]
            : []),
        ]}
        tile={<RoleTile role={selected} size={32} />}
        title={name}
        badge={selected.unrestricted ? <PrivilegedLabel /> : undefined}
        description={
          selected.unrestricted
            ? t('permissionAdmin.role.privilegedHint')
            : (selected.description ?? t('permissionAdmin.role.noDescription'))
        }
        switchLabel={t('permissionAdmin.page.switchRole')}
        actions={
          sub === 'permissions' &&
          role &&
          !selected.unrestricted &&
          !editingPermissions ? (
            <Button
              className='pointer-coarse:h-10'
              disabled={!(canUpdate && selected.editable)}
              title={
                canUpdate && selected.editable
                  ? undefined
                  : t('permissionMatrix.edit.notAllowed')
              }
              onClick={() => startEditRef.current?.()}
            >
              <Pencil aria-hidden />
              {t('permissionMatrix.edit.start')}
            </Button>
          ) : undefined
        }
        menu={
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
              onCopy &&
                !selected.unrestricted && {
                  key: 'copy',
                  label: t('permissionAdmin.role.copy'),
                  onClick: onCopy,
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
        }
        tabs={
          <DetailTabs
            label={name}
            value={sub}
            onChange={(next) =>
              goSub({ sub: next === subsOf(selected)[0] ? undefined : next })
            }
            tabs={subsOf(selected).map((item) => ({
              value: item,
              label: t(`permissionAdmin.page.sub.${item}`),
              // A count only on the tab that is a list: people who receive the role, each once.
              count: item === 'assignees' ? selected.recipientCount : undefined,
            }))}
          />
        }
      />
      {sub === 'permissions' ? (
        detail.error ? (
          <TabBody>
            <EmptyLine
              tone='error'
              action={
                <Button variant='outline' size='sm' onClick={detail.reload}>
                  {t('settings.retry')}
                </Button>
              }
            >
              {t('permissionAdmin.page.loadFailed')}
            </EmptyLine>
          </TabBody>
        ) : !role ? (
          <DetailSkeleton header={false} />
        ) : (
          <div className='flex min-h-0 flex-1 flex-col overflow-y-auto'>
            <RolePermissions
              key={`${role.key}:${role.revision ?? ''}`}
              catalog={catalog}
              adminItems={adminItems}
              role={role}
              canEdit={canUpdate && role.editable && !role.unrestricted}
              params={params}
              safeGo={safeGo}
              onLayoutChange={onLayoutChange}
              onDirty={onDirty}
              registerDiscard={registerDiscard}
              onReload={detail.reload}
              onEditingChange={setEditingPermissions}
              editFromHead
              registerEditStart={registerEditStart}
              onCreateRole={onCreate}
              roleCount={roleCount}
              onSaved={(saved) => {
                detail.replaceData({ data: saved });
                onRolesChanged();
              }}
            />
          </div>
        )
      ) : sub === 'assignees' ? (
        <AssigneesPanel
          roleKey={selected.key}
          roleName={name}
          canAssign={canAssign}
          locked={
            selected.unrestricted && !viewerUnrestricted
              ? t('permissionAdmin.role.privilegedAssign')
              : undefined
          }
          params={params}
          safeGo={safeGo}
          onSaved={onRolesChanged}
        />
      ) : (
        <RoleHistory roleKey={selected.key} params={params} safeGo={safeGo} />
      )}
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
            onRolesChanged();
          }}
        />
      ) : null}
      {/* RoleView is keyed by the role on the page, so nothing inside needs the role as its key. */}
      <RoleDeleteDialog
        roleKey={selected.key}
        name={name}
        open={deleting}
        onClose={() => setDeleting(false)}
        onDeleted={() => {
          setDeleting(false);
          onDeleted();
        }}
      />
    </DetailPane>
  );
}
