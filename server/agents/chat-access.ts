import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { defineHttpMiddleware } from '@nocobase/app-server/router';
import type { Context } from 'hono';

/**
 * Who may chat with the AI assistant (`.agents/rules/agents.md`). The plugin lets every signed-in person talk to its own
 * model agent as soon as a default chat model exists, which spends the owner's API key; the application therefore
 * puts one permission, `erp.assistant` `use` ("Dùng trợ lý AI"), in front of every route that starts or feeds a chat.
 * Reading a conversation, its history, stopping or deleting one stays with the owner and needs nothing more.
 */
export const ASSISTANT_ACCESS = {
  id: 'erp.assistant',
  actions: ['use'],
} as const;

/**
 * The plugin's writes that start a chat, send into it, change who answers it or attach a file to it, and the routes
 * outside the chat that queue a run of an agent. Runner agents are covered like the application's own: they share these
 * routes, and an agent's `chatRoles` (all members by default; the plugin offers no default to set) does not replace this.
 */
const GATED: readonly { readonly method: string; readonly path: RegExp }[] = [
  { method: 'POST', path: /\/agents\/conversations$/u },
  {
    method: 'POST',
    path: /\/agents\/conversations\/[^/]+\/(messages|queue|resend|approval|switchAgent)$/u,
  },
  { method: 'PATCH', path: /\/agents\/conversations\/[^/]+\/config$/u },
  { method: 'PATCH', path: /\/agents\/chatPreferences$/u },
  { method: 'POST', path: /\/agents\/chatAttachments$/u },
  // Ways outside the chat to make an agent run (audited 2026-12-08, beta.26): retrying a run queues the same input
  // again, so a person who lost the permission cannot restart an old run; confirming or running as oneself a run
  // request (work given to an agent by a subject the application registers; none today) queues the run.
  { method: 'POST', path: /\/agents\/runs\/[^/]+\/retry$/u },
  { method: 'POST', path: /\/agents\/runRequests\/[^/]+\/(confirm|runAsMe)$/u },
];

export const isGatedChatRequest = (method: string, pathname: string): boolean =>
  GATED.some((entry) => entry.method === method && entry.path.test(pathname));

/**
 * Scoped to those paths only (`isGatedChatRequest`): the plugin's other routes authenticate themselves (runners by key,
 * runs by token), so no `*` rule is installed. Root and anyone holding the permission pass; others get the standard 403.
 * An HTTP middleware, not an API route: the plugin mounts its own router first, and only middleware runs ahead of it.
 */
export const assistantAccessMiddleware = defineHttpMiddleware<Application>({
  name: 'erp2/agents/chat-access',
  register(router, app) {
    router.use('/api/agents/*', async (context: Context, next) => {
      if (!isGatedChatRequest(context.req.method, context.req.path))
        return next();
      const signedIn = app.container.resolve(authenticationToken).required();
      const withAuthz = app.container.resolve(authorizationToken).middleware();
      return signedIn(context as never, async () => {
        await withAuthz(context as never, async () => {
          const access = (
            context.var as unknown as { authz: AuthorizationContext }
          ).authz;
          await access.require({
            resource: { type: 'settings', id: ASSISTANT_ACCESS.id },
            action: 'use',
          });
          await next();
        });
      });
    });
  },
});
