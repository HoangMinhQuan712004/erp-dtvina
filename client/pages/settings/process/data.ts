/**
 * System settings › Quy trình as the browser reads it: `/api/process/*` (.agents/rules/process.md) and the flows of
 * `/api/approvals/flows` (.agents/rules/approval.md). Shapes follow the server routes; the API document has the exact
 * ones.
 */
import { useCan } from '@nocobase/app-plugin-authorization/client';
import type { LifecycleDescription } from '@nocobase/lifecycle';

import {
  DOCUMENT_STATUSES,
  type DocumentStatus,
} from '#components/document-status';
import type { FlowDiagramStepKind } from '#components/flow-diagram';
import type { Tone } from '#components/tone';
import { useListData } from '#hooks/use-list-data';

export const PROCESS_TONE: Tone = 'lime';
export const PROCESS_SETTINGS = { type: 'settings', id: 'process' } as const;

export type ProcessAction =
  'read' | 'parameters' | 'approvalFlows' | 'delegations' | 'assignment';

export function useProcessCan(action: ProcessAction): boolean {
  return useCan({ resource: PROCESS_SETTINGS, action }).can;
}

export interface ProcessTypeSummary {
  readonly type: string;
  readonly title: string;
  readonly subsystem: string;
  readonly processVersion: number;
  readonly hasExecution: boolean;
  readonly parts: readonly {
    readonly key: string;
    readonly type: string;
    readonly title: string;
  }[];
  readonly parameterCount: number;
  /** Active approval flows of the type, and its documents in a running approval. */
  readonly flowCount?: number;
  /** Approval steps the type's active flows hold in all; 0 means documents are approved at once. */
  readonly stepCount?: number;
  /** The titles of the default flow's steps, in order: who approves, readable in the list. */
  readonly approvers?: readonly string[];
  /** The active flows, cases first and the default last, each with the titles of its steps (the list's sub-rows). */
  readonly flows?: readonly {
    readonly id: string;
    readonly title: string;
    readonly isDefault: boolean;
    readonly approvers: readonly string[];
  }[];
  readonly waitingCount?: number;
}

export interface ProcessParameter {
  readonly name: string;
  readonly type: string;
  readonly title: string;
  readonly description: string | null;
  readonly default: number | boolean;
  readonly min?: number;
  readonly max?: number;
  readonly value: number | boolean;
  /** The state or transition of the diagram this parameter belongs to; null when it binds to none. */
  readonly binding?: {
    readonly state?: string;
    readonly transition?: string;
  } | null;
}

export interface ApprovalFlowSummary {
  readonly id: string;
  readonly type: string;
  readonly title: string;
  readonly sort: number;
  readonly isDefault: boolean;
  readonly active: boolean;
  readonly version: number;
  readonly levelCount?: number;
}

export interface ProcessTypeDetail {
  readonly type: string;
  readonly title: string;
  readonly subsystem: string;
  readonly processVersion: number;
  readonly versions: readonly number[];
  readonly diagram: {
    readonly description: LifecycleDescription;
    readonly mermaid: string;
  };
  readonly parts: readonly {
    readonly key: string;
    readonly type: string;
    readonly title: string;
    readonly overrun: unknown;
  }[];
  readonly parameters: readonly ProcessParameter[];
  readonly parameterVersion: {
    readonly id: string;
    readonly version: number;
    readonly savedById: string | null;
    /** Who saved them, as the page names a person; null for a system save or someone no longer there. */
    readonly savedByName?: string | null;
    readonly savedAt: string;
  } | null;
  readonly followUps: readonly {
    readonly name: string;
    readonly title: string;
    readonly on: string | readonly string[];
    readonly attempts: number;
    readonly retry?: { readonly attempts: number };
    readonly version: number;
  }[];
  readonly approval: {
    readonly submitLabel: 'submit' | 'confirm';
    readonly flows: readonly ApprovalFlowSummary[];
  };
}

export interface ParameterVersion {
  readonly id: string;
  readonly version: number;
  readonly values: Readonly<Record<string, number | boolean>>;
  readonly savedById: string | null;
  readonly savedByName?: string | null;
  readonly savedAt: string;
}

export function typePath(type: string): string {
  return `process/types/${encodeURIComponent(type)}`;
}

export function useProcessTypes() {
  return useListData<{ data: readonly ProcessTypeSummary[] }>('process/types', {
    keepPreviousData: true,
  });
}

export function useProcessType(type: string | null) {
  return useListData<{ data: ProcessTypeDetail }>(
    type ? typePath(type) : 'process/types/-',
    {
      active: Boolean(type),
      keepPreviousData: true,
    },
  );
}

/** The type picked on a tab: `?type=` when it is a known type, else the first. */
export function pickType(
  types: readonly ProcessTypeSummary[] | undefined,
  requested: string | null,
): ProcessTypeSummary | undefined {
  return types?.find((item) => item.type === requested) ?? types?.[0];
}

/** Process run states: a document status reads in the document palette. */
export const RUN_LIST_KEYS = [
  'type',
  'q',
  'status',
  'pendingApproval',
  'failed',
] as const;

export function isDocumentStatus(value: string): value is DocumentStatus {
  return (DOCUMENT_STATUSES as readonly string[]).includes(value);
}

/** How the process diagram draws each document status. */
export const STATE_KIND: Readonly<Record<string, FlowDiagramStepKind>> = {
  draft: 'start',
  review: 'approval',
  returned: 'exception',
  approved: 'success',
  active: 'work',
  paused: 'exception',
  completed: 'success',
  closed: 'success',
  cancelled: 'negative',
};

/** A parameter's value in words: yes or no, or the number with its unit when the name says hours. */
export function parameterValue(
  parameter: Pick<ProcessParameter, 'type' | 'name'>,
  value: number | boolean | undefined,
  t: (key: string, options?: Record<string, unknown>) => string,
  locale: string,
): string {
  if (value === undefined) return '';
  if (typeof value === 'boolean')
    return t(value ? 'approval.task.yes' : 'approval.task.no');
  return /hours?$/iu.test(parameter.name)
    ? t('process.admin.parameters.hours', { count: value })
    : value.toLocaleString(locale);
}
