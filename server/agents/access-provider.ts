import type { Application } from '@nocobase/app-server/application';
import {
  agentsAccessToken,
  type AgentsAccess,
} from '@nocobase/app-plugin-agents/server/tokens';
import { agentsToken } from '@nocobase/app-plugin-agents/server/tokens';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import { permissionAdminServiceToken } from '../permissions/service.js';
import { appText } from '../providers/audit.js';
import { ASSISTANT_ACCESS } from './chat-access.js';
import { AiSetupService, aiSetupServiceToken } from './setup-status.js';

/**
 * Tells the agents plugin how far each caller's business actions reach (`agents.agents/edit`, which edits skills).
 *
 * Every level is `none`: this delivery gives the assistant chat only. Who manages agents, model services, runtimes,
 * skills and prices is decided by the five settings items (`agents.*`, read or manage) that the role catalog grants,
 * and who may chat with an agent by its `chatRoles`. Nothing is granted to `authenticated:*`, to the `member` role or
 * to "Thành viên". Business actions of agents (edit own
 * skills, work for agents) are declared later by changing this binding, never by widening a shared role; see
 * `.agents/rules/agents.md`.
 */
export const noBusinessAccess: AgentsAccess = {
  scopeOf: () => Promise.resolve('none'),
};

export default class AgentsAccessProvider extends ServiceProvider<Application> {
  public readonly name = 'app/agents-access';

  public override register(): void {
    this.app.container.singleton(agentsAccessToken, () => noBusinessAccess);
    // The three answers of the "Bắt đầu" band (`GET /api/aiAssistant/setup`).
    this.app.container.singleton(
      aiSetupServiceToken,
      () =>
        new AiSetupService({
          connection: () =>
            this.app.container.resolve(databaseManagerToken).connection(),
          permissions: () =>
            this.app.container.resolve(permissionAdminServiceToken),
          reporting: () =>
            this.app.container.resolve(agentsToken).reporting as never,
        }),
    );
  }

  /** The one permission that lets a role chat ("Dùng trợ lý AI"), listed in the role matrix under Quản trị. */
  public override boot(): Promise<void> {
    const container = this.app.container;
    // The application's chat is conversation only: no `bash` and no `skill` tool in native sessions. The plugin enables
    // both by default; its Shell is a virtual interpreter (no host files or programs), but it hands the model a
    // credential for the application's own command line, which a plain chat does not need. See .agents/rules/agents.md.
    if (container.has(agentsToken))
      container
        .resolve(agentsToken)
        .onlineAgent.configurator.registerOnlineAgentGlobalScope({ tool: [] });
    if (!container.has(authorizationToken)) return Promise.resolve();
    const authz = container.resolve(authorizationToken);
    authz.ui.sections.add({
      name: 'erp2.assistant',
      title: appText('assistant.permissions.section'),
      parent: 'administration',
    });
    authz.settings.add({
      id: ASSISTANT_ACCESS.id,
      title: appText('assistant.permissions.settings'),
      actions: ASSISTANT_ACCESS.actions.map((name) => ({
        name,
        title: appText(`assistant.permissions.actions.${name}`),
      })),
    });
    authz.ui.place(
      { type: 'settings', id: ASSISTANT_ACCESS.id },
      { section: 'erp2.assistant' },
    );
    return Promise.resolve();
  }
}
