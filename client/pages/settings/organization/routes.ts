import { Network } from 'lucide-react';
import {
  defineSystemSettingsRoutes,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

import { withTone } from '#lib/module-tone';

/**
 * System settings → Organisation (docs/design/organization.md), beside Users and Permission management because units,
 * heads and deputies decide who inherits which roles. The selected unit (`u`), its tab (`t`), the chart or the people in
 * no unit (`v`) and the search (`q`) live in the query (organization-ui.md, session T-C1).
 */
const organizationRoutes: AppClientRouteContribution = defineSystemSettingsRoutes([
  {
    parent: SYSTEM_SETTINGS_CATEGORIES.account,
    name: 'settingsOrganization',
    path: '/organization',
    auth: 'required',
    authz: { resource: { type: 'settings', id: 'org.units' }, action: 'read' },
    // Module tone (docs/design/visual-language.md): teal, apart from Users and Permissions beside it.
    navigation: withTone({
      title: 'org.title',
      description: 'org.description',
      icon: Network,
      tone: 'teal',
    }),
    breadcrumb: { title: 'org.title' },
    // The tree and the unit beside it (grid/page.tsx); the older address keys (`unit`, `tab`, `view`, `p`, `d`) are read there.
    componentLoader: () => import('./grid/page.js'),
    // Adding and editing a unit are route dialogs over the page (redo 2026-11-21): a link or a reload reopens them,
    // and closing returns to the page with its query. They change units, so they need the update permission.
    children: [
      {
        name: 'settingsOrganizationUnitNew',
        path: 'units/new',
        auth: 'required',
        authz: {
          resource: { type: 'settings', id: 'org.units' },
          action: 'update',
        },
        presentation: { kind: 'dialog', title: 'org.form.createTitle' },
        componentLoader: () => import('./unit-form.js'),
      },
      // Editing from the tree, a unit's header or the chart: the dialog alone over the page.
      {
        name: 'settingsOrganizationUnitEdit',
        path: 'units/edit/:unitId',
        auth: 'required',
        authz: {
          resource: { type: 'settings', id: 'org.units' },
          action: 'update',
        },
        presentation: { kind: 'dialog', title: 'org.form.editTitle' },
        componentLoader: () => import('./unit-edit.js'),
      },
      // A line of a unit's Nhật ký tab opens the audit trail's "Chi tiết thao tác" drawer over this page (overlay.md,
      // "The same drawer over another page"), with the same module. It reads `GET /api/audit/events/:id`, so it needs
      // the audit trail's grant on top of this page's; without it a line is plain text (`unit-log.tsx`).
      {
        name: 'settingsOrganizationAuditEvent',
        path: 'log/:eventId',
        auth: 'required',
        authz: {
          resource: { type: 'settings', id: 'audit.events' },
          action: 'read',
        },
        presentation: { kind: 'drawer', title: 'audit.detail.title' },
        componentLoader: () => import('../audit/event-detail.js'),
      },
      // A unit opened from the table was a drawer here (docs/design/drawer.md, 2026-11-22). The table went with the
      // page redo (organization-ui.md, T-C1), so the address now opens the page at that unit (`?u=`); the route id and
      // its child stay because stored page grants and old links name them, and `units/:unitId/edit` still opens the
      // edit dialog over the page.
      {
        name: 'settingsOrganizationUnit',
        path: 'units/:unitId',
        auth: 'required',
        componentLoader: () => import('./unit-drawer.js'),
        children: [
          {
            name: 'settingsOrganizationUnitDrawerEdit',
            path: 'edit',
            auth: 'required',
            authz: {
              resource: { type: 'settings', id: 'org.units' },
              action: 'update',
            },
            presentation: { kind: 'dialog', title: 'org.form.editTitle' },
            componentLoader: () => import('./unit-edit.js'),
          },
        ],
      },
      // A person's profile opened from a unit's Thành viên or a person's sheet: the same drawer as under Người dùng,
      // over this page with its unit and tab kept (overlay.md: an overlay opens over the view the user is on).
      {
        name: 'settingsOrganizationUser',
        path: 'users/:userId',
        auth: 'required',
        authz: { resource: { type: 'user', id: '*' }, action: 'read' },
        presentation: { kind: 'drawer', title: 'userAdmin.profile.title' },
        componentLoader: () => import('../user-admin/profile-over-org.js'),
      },
    ],
  },
]);

export default organizationRoutes;
