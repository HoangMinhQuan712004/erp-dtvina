import { Users, ShieldCheck } from 'lucide-react';
import {
  defineSystemSettingsRoutes,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

import { withTone } from '#lib/module-tone';

/**
 * Users and Permission management, in the Accounts and permissions category of System settings. These pages replace
 * the Users plugin's pages and the Authorization plugin's Roles pages, which `client/plugins.ts` leaves unregistered
 * (`.agents/rules/users-permissions.md`); the names, paths and `authz` are the ones stored page grants refer to.
 */
const systemSettingsRoutes: AppClientRouteContribution =
  defineSystemSettingsRoutes([
    {
      parent: SYSTEM_SETTINGS_CATEGORIES.account,
      name: 'settingsUsers',
      path: '/users',
      auth: 'required',
      authz: { resource: { type: 'user', id: '*' }, action: 'read' },
      navigation: withTone({
        title: 'settings.users',
        description: 'settings.usersDescription',
        icon: Users,
        tone: 'blue',
      }),
      breadcrumb: { title: 'settings.users' },
      componentLoader: () => import('./users.js'),
      children: [
        // The forms declare their presentation, so the dialog or drawer opens at once and the wait for the form's module,
        // its authorization and its data stays inside it instead of under the list.
        {
          name: 'settingsUserCreate',
          path: 'create',
          authz: { resource: { type: 'user', id: '*' }, action: 'create' },
          presentation: { kind: 'dialog', title: 'settings.newUser' },
          componentLoader: () => import('./user-form.js'),
        },
        // Invitations (2026-11-21, build-decisions.md "Mời người dùng"): a child page over the list, like the profile,
        // so the list keeps its filters. The Users plugin's `invite` action guards it, as it guards the plugin's routes.
        // Declared before `:userId`, which would otherwise match the segment.
        {
          name: 'settingsUserInvitations',
          path: 'invitations',
          authz: { resource: { type: 'user', id: '*' }, action: 'invite' },
          breadcrumb: { title: 'userAdmin.invitations.title' },
          componentLoader: () => import('./user-admin/invitations.js'),
        },
        // The person's profile (redo 2026-11-21, storage/ui-workflow/redo-users-permissions/design.md §3.2): over the
        // list, so the list keeps its filters and scroll. Since 2026-11-22 it is a drawer (docs/design/drawer.md) at the
        // same address, so links and grants stay; a drawer has no breadcrumb. It was a child page for a few hours on
        // 2026-11-24; the owner chose the drawer again the same day (roles-page-ui.md, mục 4, "Biến thể"). Opened from
        // Vai trò or Tổ chức it is the same drawer over that page (`settingsPermissionUser`, `settingsOrganizationUser`).
        {
          name: 'settingsUser',
          path: ':userId',
          presentation: { kind: 'drawer', title: 'userAdmin.profile.title' },
          componentLoader: () => import('./user-admin/profile.js'),
        },
        // A sibling of the profile: "Sửa thông tin" from a row's menu is a small dialog over the list, and closing it
        // returns to the list (design review, item 1). The profile edits the same fields in place.
        {
          name: 'settingsUserEdit',
          path: ':userId/edit',
          presentation: { kind: 'dialog', title: 'settings.editUser' },
          componentLoader: () => import('./user-form.js'),
        },
      ],
    },
    {
      // Application change: the template's generic Roles page is replaced by Vai trò (docs/design/permissions.md,
      // mục 4, and access-redesign.md): a matrix of every document type per role, who receives it (people, units,
      // positions), role comparison and the permission history. The id and path keep the older "permissions" name, as
      // stored page grants name them. The template's generic Roles editor was removed: it cannot express data scopes
      // per type or information groups.
      parent: SYSTEM_SETTINGS_CATEGORIES.account,
      name: 'settingsPermissions',
      path: '/permissions',
      auth: 'required',
      authz: {
        resource: { type: 'settings', id: 'authorization.permission-sets' },
        action: 'read',
      },
      navigation: withTone({
        title: 'permissionAdmin.title',
        description: 'permissionAdmin.description',
        icon: ShieldCheck,
        tone: 'violet',
      }),
      breadcrumb: { title: 'permissionAdmin.title' },
      componentLoader: () => import('./permissions/index.js'),
      children: [
        {
          name: 'settingsRoleNew',
          path: 'roles/new',
          authz: {
            resource: { type: 'settings', id: 'authorization.permission-sets' },
            action: 'create',
          },
          presentation: {
            kind: 'dialog',
            title: 'permissionAdmin.role.dialog.createTitle',
          },
          componentLoader: () => import('./permissions/role-dialog.js'),
        },
        {
          // A person's profile opened from Vai trò (Người nhận, a history line): the same drawer as under Người dùng, over
          // this page with its role and tab kept (overlay.md: an overlay opens over the view the user is on). Without
          // `userTab` it opens at Quyền, as this address always did. The route id and grant stay.
          name: 'settingsPermissionUser',
          path: 'users/:userId',
          authz: { resource: { type: 'user', id: '*' }, action: 'read' },
          presentation: { kind: 'drawer', title: 'userAdmin.profile.title' },
          componentLoader: () => import('./user-admin/profile-over-roles.js'),
        },
        {
          // A line of a role's Nhật ký or of Nhật ký chung: the audit's "Chi tiết thao tác" drawer, over this page with
          // its role and tab kept (components.md, "A record's change log is its own Nhật ký tab"). Reading it needs the
          // audit's own grant, as under Hệ thống › Audit.
          name: 'settingsPermissionAuditEvent',
          path: 'log/:eventId',
          authz: {
            resource: { type: 'settings', id: 'audit.events' },
            action: 'read',
          },
          presentation: { kind: 'drawer', title: 'audit.detail.title' },
          componentLoader: () => import('./audit/event-detail.js'),
        },
      ],
    },
  ]);
export default systemSettingsRoutes;
