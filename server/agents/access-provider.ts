import type { Application } from '@nocobase/app-server/application';
import {
  agentsAccessToken,
  type AgentsAccess,
} from '@nocobase/app-plugin-agents/server/tokens';
import { ServiceProvider } from '@nocobase/service-provider';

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
  }
}
