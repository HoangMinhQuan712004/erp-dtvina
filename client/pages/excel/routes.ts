import { FileSpreadsheetIcon, History } from 'lucide-react';
import {
  defineAppRoutes,
  defineSystemSettingsRoutes,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

import { withTone } from '#lib/module-tone';

const SETTINGS_READ = {
  resource: { type: 'settings', id: 'erp.excel' },
  action: 'read',
} as const;

/**
 * Excel import and export (build-plan.md, phase 12; `.agents/rules/import-export.md`).
 *
 * - `/excel`: the person's own history, reached from a list's Excel button and Ctrl+K, with the task drawer `/excel/tasks/:taskId`
 *   (the address of the Inbox notices). `GET /api/excel/tasks` answers only the caller's own tasks: no page grant.
 * - `/excel/import/:type`: the import of one type, opened from a list's "Xuất Excel" menu or the history's "Nhập dữ
 *   liệu"; the server checks the type's `import` action, so the page needs no grant of its own.
 * - System settings → Nhập và xuất Excel: everyone's history and the row limit, settings item `erp.excel`.
 */
const excelRoutes: AppClientRouteContribution = defineAppRoutes([
  {
    authz: 'skip',
    auth: 'required',
    name: 'excel',
    path: '/excel',
    breadcrumb: { title: 'excel.page.title' },
    componentLoader: () => import('./index.js'),
    children: [
      {
        name: 'excelTask',
        path: 'tasks/:taskId',
        presentation: { kind: 'drawer', title: 'excel.task.title' },
        componentLoader: () => import('./task.js'),
      },
    ],
  },
  {
    authz: 'skip',
    auth: 'required',
    name: 'excelImport',
    path: '/excel/import/:type',
    // The trail "Nhập và xuất Excel › Nhập <loại>" is set by the page (`usePageBreadcrumb`): a route breadcrumb
    // names no parent outside its URL tree.
    breadcrumb: { title: 'excel.import.titlePlain' },
    componentLoader: () => import('./import.js'),
  },
]);

/** System settings → Nhập và xuất Excel (the module group; among the shared settings, category `automation`). */
export const excelSettingsRoutes: AppClientRouteContribution =
  defineSystemSettingsRoutes([
    {
      parent: SYSTEM_SETTINGS_CATEGORIES.automation,
      kind: 'module',
      name: 'excelAdmin',
      // Module tone (docs/design/visual-language.md): teal, as the personal page.
      navigation: withTone({
        title: 'excel.admin.title',
        description: 'excel.admin.description',
        icon: FileSpreadsheetIcon,
        tone: 'teal',
      }),
      breadcrumb: { title: 'excel.admin.title' },
      children: [
        {
          name: 'excelAdminHistory',
          path: '/excel',
          auth: 'required',
          authz: SETTINGS_READ,
          navigation: { title: 'excel.admin.historyTab', icon: History },
          breadcrumb: { title: 'excel.admin.historyTab' },
          componentLoader: () => import('../settings/excel/history.js'),
          children: [
            {
              name: 'excelAdminTask',
              path: 'tasks/:taskId',
              presentation: { kind: 'drawer', title: 'excel.task.title' },
              componentLoader: () => import('./task.js'),
            },
            // Giới hạn nhập: no longer a tab of its own (docs/design/lam-lai-chung-tu.md, mục 5.1); a dialog over the history,
            // still at /excel/settings so the old link opens it.
            {
              name: 'excelAdminSettings',
              path: 'settings',
              authz: SETTINGS_READ,
              presentation: {
                kind: 'dialog',
                title: 'chungTu.excelLimits.title',
              },
              componentLoader: () =>
                import('../settings/excel/limits-dialog.js'),
            },
          ],
        },
      ],
    },
  ]);

export default excelRoutes;
