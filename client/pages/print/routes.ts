import { FileTextIcon, History, PrinterIcon, TagsIcon } from 'lucide-react';
import {
  defineSystemSettingsRoutes,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';

import { withTone } from '#lib/module-tone';

const MANAGE = {
  resource: { type: 'settings', id: 'erp.print' },
  action: 'manage',
} as const;

/**
 * System settings → Mẫu in (`.agents/rules/print.md`): the print templates of every document type and report, the tags a
 * template may use, and the module's own Nhật ký. Every tab needs `erp.print`
 * `manage` (the Nhật ký tab also the audit trail's read). Printing itself has no page: it is the "In" screen opened from
 * a record, a list or a report.
 */
const printRoutes: AppClientRouteContribution = defineSystemSettingsRoutes([
  {
    parent: SYSTEM_SETTINGS_CATEGORIES.automation,
    kind: 'module',
    name: 'printAdmin',
    navigation: withTone({
      title: 'print.admin.title',
      description: 'print.admin.description',
      icon: PrinterIcon,
      tone: 'rose',
    }),
    breadcrumb: { title: 'print.admin.title' },
    children: [
      {
        name: 'printTemplates',
        path: '/print/templates',
        auth: 'required',
        authz: MANAGE,
        navigation: { title: 'print.admin.templatesTab', icon: FileTextIcon },
        breadcrumb: { title: 'print.admin.templatesTab' },
        componentLoader: () => import('./templates.js'),
        children: [
          {
            name: 'printTemplateUpload',
            path: 'upload',
            presentation: { kind: 'drawer', title: 'print.admin.upload.open' },
            componentLoader: () => import('./upload-drawer.js'),
          },
          {
            name: 'printTemplate',
            path: ':templateId',
            presentation: { kind: 'drawer', title: 'print.admin.drawer.title' },
            componentLoader: () => import('./template-drawer.js'),
            children: [
              {
                name: 'printTemplateReplace',
                path: 'replace',
                presentation: {
                  kind: 'drawer',
                  title: 'print.admin.actions.revise',
                },
                componentLoader: () => import('./upload-drawer.js'),
              },
            ],
          },
        ],
      },
      {
        name: 'printTags',
        path: '/print/tags',
        auth: 'required',
        authz: MANAGE,
        navigation: { title: 'print.admin.tagsTab', icon: TagsIcon },
        breadcrumb: { title: 'print.admin.tagsTab' },
        componentLoader: () => import('./tags.js'),
      },
      {
        name: 'printLog',
        path: '/print/log',
        auth: 'required',
        authz: {
          resource: { type: 'settings', id: 'audit.events' },
          action: 'read',
        },
        navigation: { title: 'print.admin.logTab', icon: History },
        breadcrumb: { title: 'print.admin.logTab' },
        componentLoader: () => import('./log.js'),
      },
    ],
  },
]);

export default printRoutes;
