import {
  defineAppRoutes,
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
 * System settings → Document numbering (docs/design/numbering.md; storage/ui-workflow/numbering-ui/design.md). The
 * type being looked at is `?type=` on the page; the pattern editor and "set next number" are dialogs over it, as child
 * routes, so a link opens them and Back closes them. Every change needs `settings:numbering.series` update.
 */
const numberingRoutes: AppClientRouteContribution = defineAppRoutes([
  {
    parent: 'settingsSystem',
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
          kind: 'dialog',
          title: 'numbering.admin.editor.createTitle',
        },
        componentLoader: () => import('./series-dialog.js'),
      },
      {
        name: 'numberingSeriesEdit',
        path: ':seriesId/edit',
        authz: UPDATE,
        presentation: {
          kind: 'dialog',
          title: 'numbering.admin.editor.editTitle',
        },
        componentLoader: () => import('./series-dialog.js'),
      },
      {
        name: 'numberingSeriesNext',
        path: ':seriesId/next',
        authz: UPDATE,
        presentation: { kind: 'dialog', title: 'numbering.admin.next.title' },
        componentLoader: () => import('./next-dialog.js'),
      },
    ],
  },
]);

export default numberingRoutes;
