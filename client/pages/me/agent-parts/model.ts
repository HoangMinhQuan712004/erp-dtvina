import type { useChatAgents } from '@nocobase/app-plugin-agents/client/chat';

export type ChatAgentRow = NonNullable<
  ReturnType<typeof useChatAgents>['data']
>[number];

export interface Preferences {
  readonly defaultAgentId: string | null;
  readonly effort: string | null;
}

/** The levels of the scale. An older level outside them is shown as one more stop, so it is not lost. */
export const EFFORTS = ['low', 'medium', 'high', 'xhigh'] as const;

export interface AgentUsage {
  readonly days: readonly {
    readonly day: string;
    readonly runs: number;
    readonly cost: number;
  }[];
  readonly totalRuns: number;
  readonly currency: string | null;
}
