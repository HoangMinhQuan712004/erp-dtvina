import {
  defineSystemSettingsRoutes,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';
import { ListOrdered } from 'lucide-react';

import { withTone } from '#lib/module-tone';

const READ = {
  resource: { type: 'settings', id: 'numbering.series' },
  action: 'read',
} as const;
const UPDATE = {
  resource: { type: 'settings', id: 'numbering.series' },
  action: 'update',
} as const;

/**
 * System settings → Document numbering (docs/design/numbering.md; docs/design/lam-lai-5-module.md). The type being
 * looked at is `?type=` on the page; adding or editing a pattern, setting its next number and the type's history are
 * drawers over it, as child routes, so a link opens them and Back closes them. Every change needs
 * `settings:numbering.series` update; the history is read from the audit trail (its own read right is asked on the
 * button).
 */
const numberingRoutes: AppClientRouteContribution = defineSystemSettingsRoutes([
  {
    parent: SYSTEM_SETTINGS_CATEGORIES.automation,
    name: 'numberingSettings',
    path: '/numbering',
    auth: 'required',
    authz: READ,
    // Module tone (docs/design/visual-language.md): orange.
    navigation: withTone({
      title: 'numbering.admin.title',
      description: 'numbering.admin.description',
      icon: ListOrdered,
      tone: 'orange',
    }),
    breadcrumb: { title: 'numbering.admin.title' },
    componentLoader: () => import('./index.js'),
    children: [
      {
        name: 'numberingSeriesNew',
        path: 'new',
        authz: UPDATE,
        presentation: {
          kind: 'drawer',
          title: 'numbering.admin.editor.createTitle',
        },
        componentLoader: () => import('./series-drawer.js'),
      },
      {
        name: 'numberingSeriesEdit',
        path: 'edit/:seriesId',
        authz: UPDATE,
        presentation: {
          kind: 'drawer',
          title: 'numbering.admin.editor.editTitle',
        },
        componentLoader: () => import('./series-drawer.js'),
      },
      {
        name: 'numberingSeriesNext',
        path: 'next/:seriesId',
        authz: UPDATE,
        presentation: { kind: 'drawer', title: 'numbering.admin.next.title' },
        componentLoader: () => import('./next-drawer.js'),
      },
      {
        name: 'numberingHistory',
        path: 'history',
        presentation: { kind: 'drawer', title: 'numbering.admin.history' },
        componentLoader: () => import('./history-drawer.js'),
      },
    ],
  },
]);

export default numberingRoutes;
