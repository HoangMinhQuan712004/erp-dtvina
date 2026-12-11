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
 * about document processes, three tabs (Theo loại chứng từ, Uỷ quyền, Lịch sử chạy; the flows sit in a type's page). Each tab is authorized by the action of `settings:process` it needs, so a
 * person allowed only to set delegations on others' behalf sees only that tab. A type's page and a flow's editor are
 * child pages over their tab, so the tab keeps its type and scroll; parameters and a delegation are dialogs; a run is a
 * drawer over the history.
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
        breadcrumb: { title: 'chungTu.process.tab' },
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
                name: 'processParameters',
                path: 'parameters',
                authz: allowed('parameters'),
                presentation: {
                  kind: 'dialog',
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
            componentLoader: () => import('./flow-editor.js'),
          },
          {
            name: 'processFlow',
            path: ':flowId',
            breadcrumb: { title: 'process.admin.flow.title' },
            componentLoader: () => import('./flow-editor.js'),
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
