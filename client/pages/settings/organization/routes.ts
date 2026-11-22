import { Network } from 'lucide-react';
import {
  defineAppRoutes,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

import { withTone } from '#lib/module-tone';

/**
 * System settings → Organisation (docs/design/organization.md), beside Users and Permission management because units,
 * heads and deputies decide who inherits which roles. The view, the selected unit and its tab live in the query.
 */
const organizationRoutes: AppClientRouteContribution = defineAppRoutes([
  {
    parent: 'settingsAccount',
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
    componentLoader: () => import('./index.js'),
    // Adding and editing a unit are route dialogs over the page (redo 2026-11-21): a link or a reload reopens them,
    // and closing returns to the view with its query. They change units, so they need the update permission. A unit
    // opened from the table is a drawer (below).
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
      // Editing from the tree, the chart or a table row's menu: the dialog alone over the view.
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
      // A unit opened from the table (docs/design/drawer.md, 2026-11-22): the right-hand drawer over the table, with
      // the edit dialog stacked on it at `units/:unitId/edit`, the address the edit dialog had before, so an old link
      // still opens that unit's form.
      {
        name: 'settingsOrganizationUnit',
        path: 'units/:unitId',
        auth: 'required',
        presentation: { kind: 'drawer', title: 'org.detail.label' },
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
    ],
  },
]);

export default organizationRoutes;
