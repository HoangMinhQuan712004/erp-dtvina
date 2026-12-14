import type { Application } from '@nocobase/app-server/application';
import { agentsToken } from '@nocobase/app-plugin-agents/server/tokens';
import type {
  OnlineAgentJson,
  OnlineAgentToolContext,
} from '@nocobase/app-plugin-agents/server/online-agent';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import { reportRunServiceToken } from '../accounting/financial/runs.js';
import { ReportError } from '../accounting/reports/shared.js';
import { reportSourceRegistryToken } from '../accounting/financial/sources.js';
import { NoteService } from '../accounting/notes/note-service.js';
import { accountingReportServiceToken } from '../accounting/reports/service.js';
import { auditServiceToken } from '../audit/service.js';
import { documentRegistryToken } from '../documents/registry.js';
import manifest from '../../package.json' with { type: 'json' };
import { AI_REPORT_ACTION, AI_REPORTS } from '../ai-reports/catalog.js';
import { AI_REPORT_WORDS } from '../ai-reports/catalog-words.js';
import {
  AiReportError,
  AiReportReader,
  aiReportReaderToken,
  type AiReportActor,
} from '../ai-reports/service.js';
import { appText } from '../providers/audit.js';
import { chatReportGuide, runnerReportInstructions } from './report-guide.js';

/** The scope of the application's own chat that carries the report tools. */
export const REPORT_SCOPE = 'accounting-reports';

/**
 * The scopes every new native conversation of the panel gets: the report tools and, from the providers that add theirs at
 * boot, the approval flow tools (`approval-provider.ts`). A runner conversation gets none of them.
 */
export const nativeChatScopes: string[] = [REPORT_SCOPE];

/**
 * Actions other providers offer to agents. The plugin keeps ONE action source (`agents.actions.provide` replaces the one
 * before it), so a second provider calling it would drop the report actions: they add here and this provider lists them.
 */
export const extraAgentActions: {
  key: string;
  group: string;
  groupTitle: ReturnType<typeof appText>;
  title: ReturnType<typeof appText>;
  description?: ReturnType<typeof appText>;
  defaultOn?: boolean;
}[] = [];

/**
 * What other providers tell every agent on a runner, beside the reports (`runnerReportInstructions`): each adds a function
 * of the command line's name. Read when the defaults are applied, so a provider that boots later calls `applyDefaults()`
 * again after adding its own.
 */
export const extraRunnerInstructions: ((cli: string) => string)[] = [];

/** The person behind a chat tool call: the authorization of the conversation's owner, never anything the model supplied. */
export const chatActor = (context: OnlineAgentToolContext): AiReportActor => ({
  userId: context.user.id,
  channel: 'chat',
  can: (request) => context.authorization.can(request),
});

/** What the model sees when a report is refused or fails: one message, never a stack. */
function modelError(error: unknown): Error {
  if (error instanceof AiReportError) return new Error(error.message);
  if (error instanceof ReportError)
    return new Error(`${error.reason}: ${error.message}`);
  return error instanceof Error ? error : new Error('Không đọc được báo cáo.');
}

/**
 * The accounting reports for an AI assistant (`.agents/rules/agents.md`, "AI đọc dữ liệu"): the reader service both ways in go
 * through, the chat tools and their scope, and what every agent on a runner is told. The command line side is the routes in
 * `server/routes/ai-reports.ts` and the action in `server/providers/cli-action-gate.ts`.
 */
export default class AiReportsProvider extends ServiceProvider<Application> {
  public readonly name = 'app/ai-reports';
  private releases: (() => void)[] = [];

  public override register(): void {
    const { container } = this.app;
    container.singleton(
      aiReportReaderToken,
      () =>
        new AiReportReader(
          {
            reports: () => container.resolve(accountingReportServiceToken),
            runs: () => container.resolve(reportRunServiceToken),
            connection: () =>
              container.resolve(databaseManagerToken).connection(),
            registry: () => container.resolve(documentRegistryToken),
            note: (id) =>
              new NoteService({
                connection: () =>
                  container.resolve(databaseManagerToken).connection(),
                registry: () => container.resolve(reportSourceRegistryToken),
                audit: () => undefined,
              }).view(id),
          },
          () =>
            container.has(auditServiceToken)
              ? container.resolve(auditServiceToken)
              : undefined,
        ),
    );
  }

  public override async boot(): Promise<void> {
    const { container } = this.app;
    if (!container.has(agentsToken)) return;
    const agents = container.resolve(agentsToken);
    const online = agents.onlineAgent;

    // One read-only tool for each report, all through the reader (rights of the asker, limits, audit row).
    for (const entry of AI_REPORTS)
      online.configurator.registerTool<
        Record<string, unknown>,
        OnlineAgentJson
      >(entry.tool, {
        version: '1',
        definition: (services) => ({
          description: AI_REPORT_WORDS[entry.key].description,
          inputSchema: entry.input,
          execute: async (input, { context }): Promise<OnlineAgentJson> => {
            try {
              return (await services
                .resolve(aiReportReaderToken)
                .read(
                  chatActor(context),
                  entry.key,
                  input,
                )) as unknown as OnlineAgentJson;
            } catch (error) {
              throw modelError(error);
            }
          },
        }),
      });
    // The tools are native-only, so they sit in a scope of their own and never in the global layer a runner conversation shares
    // (`.agents/skills/nocobase-app-plugin-agents/references/online-agent.md`, "Select a Runner executor").
    online.configurator.registerOnlineAgentScope(REPORT_SCOPE, {
      agentId: 'online',
      tool: AI_REPORTS.map((entry) => entry.tool),
      systemPromptTemplate: {
        template: (context) =>
          [context.systemPrompt, chatReportGuide()]
            .filter(Boolean)
            .join('\n\n'),
      },
    });
    // The plugin's panel starts a native conversation without naming a scope, and offers no default to set. A native conversation
    // is one that names no agent (or `online`) and no scope of its own; it gets the report scope. A Runner conversation is left
    // alone. Wrapping the one shared service instance keeps every entry (panel, page, "ask agent") the same.
    const original = online.realtime.bind(online);
    online.realtime = (context, options, boundary) => {
      const native = !options?.agentId || options.agentId === 'online';
      return original(
        context,
        native && !options?.sessionId && !options?.scope
          ? { ...options, scope: [...nativeChatScopes] }
          : options,
        boundary,
      );
    };
    this.releases.push(() => {
      online.realtime = original;
    });

    // The one action the report commands name, offered to agents and given to every agent by default: an agent still reads only
    // what the person who woke it may read (the gate's `allowed` runs the person's own permission).
    this.releases.push(
      agents.actions.provide(() => [
        {
          key: 'user/read',
          group: 'user',
          groupTitle: appText('assistant.userAction.group'),
          title: appText('assistant.userAction.title'),
        },
        {
          key: AI_REPORT_ACTION,
          group: 'accounting.reports',
          groupTitle: appText('assistant.reportAction.group'),
          title: appText('assistant.reportAction.title'),
          description: appText('assistant.reportAction.description'),
          defaultOn: true,
        },
        ...extraAgentActions,
      ]),
      agents.agents.setDefaults(() => ({
        instructions: [
          runnerReportInstructions(manifest.nocobase.cli.bin),
          ...extraRunnerInstructions.map((make) =>
            make(manifest.nocobase.cli.bin),
          ),
        ].join('\n\n'),
        actions: [
          AI_REPORT_ACTION,
          ...extraAgentActions
            .filter((action) => action.defaultOn)
            .map((action) => action.key),
        ],
      })),
    );
    // Agents found before this change get the same defaults. A host with no tables yet (a migration run) has nothing to write.
    await agents.agents.applyDefaults().catch(() => undefined);
  }

  public override shutdown(): Promise<void> {
    for (const release of this.releases.splice(0).reverse()) release();
    return Promise.resolve();
  }
}
