import { Users, ShieldCheck } from 'lucide-react';
import {
  defineAppRoutes,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

import { withTone } from '#lib/module-tone';

/**
 * Users and Permission management, in the Accounts and permissions category of the System settings shell
 * (`shell-routes.ts`). Register this contribution as business capabilities are developed; a bare application stays
 * without them.
 */
const systemSettingsRoutes: AppClientRouteContribution = defineAppRoutes([
  {
    parent: 'settingsAccount',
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
      // list, so the list keeps its filters and scroll. The same profile opens from Phân quyền. Since 2026-11-22 it is
      // a drawer (docs/design/drawer.md) at the same address, so links and grants stay. Since 2026-11-24 it is a child
      // page over the list (docs/design/roles-page-ui.md, mục 4, "Danh sách rộng"): the list stays mounted with its
      // filters, the profile has the list-and-detail head with Trước, Sau and ‹ back to the list.
      {
        name: 'settingsUser',
        path: ':userId',
        breadcrumb: { title: 'userAdmin.profile.title' },
        presentation: { kind: 'child-page' },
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
    parent: 'settingsAccount',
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
        // Vai trò has no Người dùng tab since 2026-11-23 (docs/design/access-redesign.md): an old link opens the
        // person's profile at its Quyền tab. The route id and grant stay, so stored page grants still name it.
        name: 'settingsPermissionUser',
        path: 'users/:userId',
        authz: { resource: { type: 'user', id: '*' }, action: 'read' },
        componentLoader: () =>
          import('./user-admin/permission-user-redirect.js'),
      },
    ],
  },
]);
export default systemSettingsRoutes;
