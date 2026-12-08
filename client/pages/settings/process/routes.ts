import {
  defineSystemSettingsRoutes,
  SYSTEM_SETTINGS_CATEGORIES,
  type AppClientRouteContribution,
} from '@nocobase/app-client/plugins';
import { GitBranch, History, UserRoundCheck, Workflow } from 'lucide-react';

import { withTone } from '#lib/module-tone';

const allowed = (action: string) =>
  ({ resource: { type: 'settings', id: 'process' }, action }) as const;

/**
 * System settings → Quy trình (process.md, "Giao diện"; approval.md, "Giao diện: chi tiết"): one module for everything
 * about document processes, four tabs. Each tab is authorized by the action of `settings:process` it needs, so a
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
        navigation: { title: 'process.admin.tabs.definitions', icon: Workflow },
        breadcrumb: { title: 'process.admin.tabs.definitions' },
        componentLoader: () => import('./definitions.js'),
        children: [
          {
            name: 'processDefinition',
            path: ':type',
            // A drawer over the list since 2026-11-22 (docs/design/drawer.md), at the same address.
            presentation: {
              kind: 'drawer',
              title: 'process.admin.definition.title',
            },
            componentLoader: () => import('./definition.js'),
            children: [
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
        navigation: { title: 'process.admin.tabs.flows', icon: GitBranch },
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
