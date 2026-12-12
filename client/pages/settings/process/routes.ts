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
 * about document processes, three tabs (Theo loại chứng từ, Uỷ quyền, Lịch sử chạy; the flows sit in a type's page), drawn as the common tab strip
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
        navigation: { title: 'chungTu.process.tab', icon: Workflow },
        // A shorter name for the top bar: on a phone the full tab name is cut to "Theo loại …".
        breadcrumb: { title: 'quyTrinh5.tabShort' },
        componentLoader: () => import('./definitions.js'),
        children: [
          {
            name: 'processDefinition',
            path: ':type',
            // The right column of the list of types since 2026-12-12 (docs/design/lam-lai-chung-tu.md, mục 2.1); it was a
            // drawer over the list before, and the tab Luồng duyệt held the flows.
            componentLoader: () => import('./definition.js'),
            children: [
              {
                name: 'processStepNew',
                path: 'steps/new',
                authz: allowed('approvalFlows'),
                presentation: {
                  kind: 'drawer',
                  title: 'chungTu.process.step.routeTitle',
                },
                componentLoader: () => import('./step-drawer.js'),
              },
              {
                // Application change (docs/design/lam-lai-5-module.md): the step to edit opens in the same drawer as a new one.
                name: 'processStepEdit',
                path: 'steps/:flowId/:index',
                authz: allowed('approvalFlows'),
                presentation: {
                  kind: 'drawer',
                  title: 'chungTu.process.step.routeTitle',
                },
                componentLoader: () => import('./step-drawer.js'),
              },
              {
                // "Thêm trường hợp": a drawer here, no longer the page `processFlowNew` (that address redirects to it).
                name: 'processCaseNew',
                path: 'cases/new',
                authz: allowed('approvalFlows'),
                presentation: {
                  kind: 'drawer',
                  title: 'quyTrinh5.case.title',
                },
                componentLoader: () => import('./case-drawer.js'),
              },
              {
                // "Sửa trường hợp": name, condition and versions of one flow, in the frame of "Thêm trường hợp".
                name: 'processCaseEdit',
                path: 'cases/:flowId',
                authz: allowed('approvalFlows'),
                presentation: {
                  kind: 'drawer',
                  title: 'quyTrinh5.case.editTitle',
                },
                componentLoader: () => import('./case-edit-drawer.js'),
              },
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
            ],
          },
        ],
      },
      {
        name: 'processFlows',
        path: '/process/flows',
        auth: 'required',
        authz: allowed('read'),
        // No tab since 2026-12-12: the flows are the "Ai duyệt" block of a type's page; this address keeps the editors.
        breadcrumb: { title: 'process.admin.tabs.flows' },
        componentLoader: () => import('./flows.js'),
        children: [
          {
            name: 'processFlowNew',
            path: 'new',
            authz: allowed('approvalFlows'),
            breadcrumb: { title: 'process.admin.flow.newTitle' },
            // Application change (docs/design/lam-lai-5-module.md): "Thêm trường hợp" is a drawer over the type's page now.
            componentLoader: () => import('./case-redirect.js'),
          },
          {
            name: 'processFlow',
            path: ':flowId',
            breadcrumb: { title: 'process.admin.flow.title' },
            componentLoader: () => import('./flow-redirect.js'),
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
            path: ':type/:recordId',
            presentation: { kind: 'drawer', title: 'process.admin.run.title' },
            componentLoader: () => import('./run-detail.js'),
          },
        ],
      },
    ],
  },
]);

export default processRoutes;
