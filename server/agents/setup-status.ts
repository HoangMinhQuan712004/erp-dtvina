import type { DatabaseConnection } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import type { PermissionAdminService } from '../permissions/service.js';
import { RUNNER_SILENCE_MS } from '../system-status/checks.js';
import { ASSISTANT_ACCESS } from './chat-access.js';

/**
 * What the "Bắt đầu" band of System settings › AI shows (docs/design/lam-lai-ai.md, mục 2.2): three yes/no answers and
 * nothing else. Never a name, an address or a count of people, so whoever may open the Agent page learns only how far
 * the set-up has got. Reads the agents plugin's tables (`agRunners`, `agModelServices`, `agAgents`, `agSettings`),
 * which are its storage, not its API; compare the column names after a plugin upgrade (`tests/server/ai-setup.test.ts`).
 */
export interface AiSetupFlags {
  /** A runner heard from in the last ten minutes, or an enabled model service. */
  readonly connected: boolean;
  /** An agent people can talk to without choosing one: an enabled agent set as the team default, or a model service. */
  readonly agentReady: boolean;
  /** Some role other than the administrator's holds "Dùng trợ lý AI" and someone receives that role. */
  readonly assistantGranted: boolean;
}

const dateOf = (value: unknown): Date | null => {
  if (value instanceof Date) return value;
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const objectOf = (value: unknown): Record<string, unknown> => {
  let parsed = value;
  if (typeof value === 'string')
    try {
      parsed = JSON.parse(value) as unknown;
    } catch {
      return {};
    }
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? (parsed as Record<string, unknown>)
    : {};
};

const hasModels = (value: unknown): boolean => {
  let parsed = value;
  if (typeof value === 'string')
    try {
      parsed = JSON.parse(value) as unknown;
    } catch {
      return false;
    }
  return Array.isArray(parsed) && parsed.length > 0;
};

export interface AiSetupDependencies {
  readonly connection: () => DatabaseConnection;
  readonly permissions: () => Pick<
    PermissionAdminService,
    'listRoles' | 'getRole'
  >;
  readonly now?: () => Date;
}

export class AiSetupService {
  constructor(private readonly deps: AiSetupDependencies) {}

  async read(): Promise<AiSetupFlags> {
    const [runnerOnline, serviceReady, agentWithDefault, assistantGranted] =
      await Promise.all([
        this.runnerOnline(),
        this.serviceReady(),
        this.agentWithDefault(),
        this.assistantGranted(),
      ]);
    return {
      connected: runnerOnline || serviceReady,
      agentReady: agentWithDefault || serviceReady,
      assistantGranted,
    };
  }

  private async runnerOnline(): Promise<boolean> {
    const rows = await this.deps
      .connection()
      .query.selectFrom('agRunners')
      .select(['lastSeenAt'])
      .where('status', '!=', 'revoked')
      .execute<{ lastSeenAt: unknown }>();
    const now = (this.deps.now ?? (() => new Date()))().getTime();
    return rows.some((row) => {
      const at = dateOf(row.lastSeenAt);
      return at !== null && now - at.getTime() <= RUNNER_SILENCE_MS;
    });
  }

  private async serviceReady(): Promise<boolean> {
    const rows = await this.deps
      .connection()
      .query.selectFrom('agModelServices')
      .select(['models'])
      .where('enabled', '=', true)
      .execute<{ models: unknown }>();
    return rows.some((row) => hasModels(row.models));
  }

  private async agentWithDefault(): Promise<boolean> {
    const connection = this.deps.connection();
    const setting = await connection.query
      .selectFrom('agSettings')
      .select(['value'])
      .where('key', '=', 'chat')
      .execute<{ value: unknown }>();
    const id = objectOf(setting[0]?.value).defaultAgentId;
    if (typeof id !== 'string' || !id) return false;
    const agents = await connection.query
      .selectFrom('agAgents')
      .select(['id'])
      .where('id', '=', id)
      .where('status', '=', 'enabled')
      .where('deletedAt', 'is', null)
      .where('archivedAt', 'is', null)
      .execute<{ id: string }>();
    return agents.length > 0;
  }

  private async assistantGranted(): Promise<boolean> {
    const permissions = this.deps.permissions();
    const roles = await permissions.listRoles();
    for (const role of roles) {
      if (role.unrestricted || role.recipientCount === 0) continue;
      const detail = await permissions.getRole(role.key);
      const admin = (detail.matrix as { admin?: readonly unknown[] }).admin;
      const held = (admin ?? []).some((entry) => {
        const item = entry as {
          resource?: { type?: string; id?: string };
          actions?: readonly string[];
        };
        return (
          item.resource?.type === 'settings' &&
          item.resource.id === ASSISTANT_ACCESS.id &&
          (item.actions ?? []).includes('use')
        );
      });
      if (held) return true;
    }
    return false;
  }
}

export const aiSetupServiceToken: ServiceToken<AiSetupService> =
  createServiceToken<AiSetupService>('erp2.aiSetup');
