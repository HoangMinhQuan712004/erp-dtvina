import {
  defineSystemSettingsRoutes,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';
import { History, UserRoundCheck, Workflow } from 'lucide-react';

import { withTone } from '#lib/module-tone';

const allowed = (action: string) =>
  ({ resource: { type: 'settings', id: 'process' }, action }) as const;

/**
 * System settings → Quy trình (process.md, "Giao diện"; approval.md, "Giao diện: chi tiết"): one module for everything
 * about document processes, three tabs (Theo loại chứng từ, Uỷ quyền, Lượt chạy; the flows sit in a type's page), drawn as the common tab strip
 * (`#lib/page-tabs`, "process"). Each tab is authorized by the action of `settings:process` it needs, so a
 * person allowed only to set delegations on others' behalf sees only that tab. A type's page and a flow's editor are
 * child pages over their tab, so the tab keeps its type and scroll; a step, a case, the parameters and a delegation are
 * drawers; a run is a drawer over the history.
 *
 * Application change: the template's workflow-management block has two tabs (definitions, executions); this module
 * uses the settings module frame's route tabs instead, so Luồng duyệt and Uỷ quyền sit beside them with their own
 * permissions (recorded in .agents/rules/process.md).
 */
const processRoutes: AppClientRouteContribution = defineSystemSettingsRoutes([
  {
    parent: SYSTEM_SETTINGS_CATEGORIES.automation,
    kind: 'module',
    name: 'processManagement',
    navigation: withTone({
      title: 'process.admin.title',
      description: 'process.admin.description',
      icon: Workflow,
      tone: 'lime',
    }),
    breadcrumb: { title: 'process.admin.title' },
    children: [
      {
        name: 'processDefinitions',
        path: '/process/definitions',
        auth: 'required',
        authz: allowed('read'),
        navigation: { title: 'luongDuyet.tab.flows', icon: Workflow },
        // A shorter name for the top bar: on a phone the full tab name is cut to "Theo loại …".
        breadcrumb: { title: 'quyTrinh5.tabShort' },
        componentLoader: () => import('./definitions.js'),
      },
      {
        // The flow of one type is a page of its own (docs/design/luong-duyet-dag.md, 5.2), not a drawer over the
        // table: the diagram needs the width, so the shell leaves out its second column (`WORKSPACE_PAGES`, shell.md).
        // The route keeps the id `processDefinition`, which page grants refer to.
        name: 'processDefinition',
        path: '/process/definitions/:type',
        auth: 'required',
        authz: allowed('read'),
        breadcrumb: { title: 'luongDuyet.crumb' },
        componentLoader: () => import('./flow/page.js'),
        children: [
          {
            // "Sơ đồ": the state diagram, a drawer since 2026-12-12 (docs/design/vong-2-danh-so-quy-trinh.md).
            name: 'processDiagram',
            path: 'diagram',
            authz: allowed('read'),
            presentation: {
              kind: 'drawer',
              title: 'quyTrinh5.blocks.diagram',
            },
            componentLoader: () => import('./diagram-drawer.js'),
          },
          {
            name: 'processParameters',
            path: 'parameters',
            authz: allowed('parameters'),
            presentation: {
              kind: 'drawer',
              title: 'process.admin.parameters.title',
            },
            componentLoader: () => import('./parameters-dialog.js'),
          },
          {
            // "Chi tiết thao tác" of a line of the Nhật ký tab that is not a version (Cần duyệt, parameters): the shared
            // audit drawer, for a viewer who may read the audit trail (docs/design/luong-duyet-dag.md, 5.10).
            name: 'processLogEvent',
            path: 'log/:eventId',
            auth: 'required',
            authz: {
              resource: { type: 'settings', id: 'audit.events' },
              action: 'read',
            },
            presentation: { kind: 'drawer', title: 'audit.detail.title' },
            componentLoader: () => import('../audit/event-detail.js'),
          },
        ],
      },
      {
        name: 'processDelegations',
        path: '/process/delegations',
        auth: 'required',
        authz: allowed('delegations'),
        navigation: {
          title: 'process.admin.tabs.delegations',
          icon: UserRoundCheck,
        },
        breadcrumb: { title: 'process.admin.tabs.delegations' },
        componentLoader: () => import('./delegations.js'),
        children: [
          {
            // "Thay hẳn một người" (docs/design/luong-duyet-dag.md, 5.8; mock-v2 25): needs `approvalFlows` as well.
            name: 'processReplaceApprover',
            path: 'replace',
            authz: allowed('approvalFlows'),
            presentation: {
              kind: 'drawer',
              title: 'luotChay.replace.title',
            },
            componentLoader: () => import('./replace-approver.js'),
          },
        ],
      },
      {
        name: 'processRuns',
        path: '/process/runs',
        auth: 'required',
        authz: allowed('read'),
        navigation: { title: 'process.admin.tabs.runs', icon: History },
        breadcrumb: { title: 'process.admin.tabs.runs' },
        componentLoader: () => import('./runs.js'),
        children: [
          {
            name: 'processRun',
            // One run of the approval (design 8: `GET /process/runs/:id`), by the run's id.
            path: ':id',
            presentation: { kind: 'drawer', title: 'process.admin.run.title' },
            componentLoader: () => import('./run-detail.js'),
          },
        ],
      },
    ],
  },
]);

export default processRoutes;
