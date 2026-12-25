import { useApiClient } from '@nocobase/app-client';
import type { FlowGraph, FlowIssue } from '@erp2/approval-graph';

import { operationKey } from '#lib/server-clock';
import { useListData } from '#hooks/use-list-data';

/** What `GET /approvals/types/:type/flow` answers. */
export interface TypeFlow {
  readonly flowId: string | null;
  readonly version: number;
  readonly active: boolean;
  readonly legacy: boolean;
  readonly graph: FlowGraph;
  readonly issues: readonly FlowIssue[];
  /** The units a place in the maker's chain finds nobody for (`CheckFacts.gaps`). */
  readonly gaps?: Readonly<Record<string, readonly string[]>>;
  readonly refs: {
    readonly users: Readonly<Record<string, string>>;
    readonly units: Readonly<Record<string, string>>;
  };
}

/** One row of the Luồng duyệt table (`GET /process/types`). */
export interface FlowRow {
  readonly type: string;
  readonly title: string;
  readonly subsystem: string;
  readonly processVersion: number;
  readonly hasExecution: boolean;
  readonly parameterCount: number;
  readonly flow: {
    readonly active: boolean;
    readonly version: number;
    readonly steps: number;
    readonly summary: {
      readonly kind: 'none' | 'chain' | 'branched';
      readonly titles: readonly string[];
      readonly field: string | null;
      readonly fieldTitle?: string | null;
      readonly branches: number;
    };
    readonly issues: { readonly errors: number; readonly warnings: number };
    readonly savedAt: string | null;
  } | null;
}

export interface Suggestion {
  readonly id: 'one' | 'two' | 'ranges' | 'copy';
  readonly field?: string | null;
  readonly bound?: number;
  readonly types?: readonly { readonly type: string; readonly title: string }[];
}

export interface RoleHolders {
  readonly [role: string]: {
    readonly total: number;
    readonly people: readonly {
      readonly id: string;
      readonly name: string;
      /** Who stands in for this person now (a delegation in force) and until when (ISO). */
      readonly delegate?: {
        readonly id: string;
        readonly name: string;
        readonly until: string;
      };
    }[];
  };
}

export interface FlowVersionRow {
  readonly version: number;
  readonly savedAt: string | null;
  readonly savedByName: string | null;
  readonly steps: number;
  readonly schema: number;
}

export interface TrialStep {
  readonly index: number;
  readonly node: string;
  readonly title: string;
  readonly after: readonly number[];
  readonly status: 'waiting' | 'skipped' | 'error';
  readonly members: readonly {
    readonly id: string;
    readonly name: string | null;
    readonly delegate?: { readonly id: string; readonly name: string | null };
  }[];
}

export interface Trial {
  readonly submitter: { readonly id: string; readonly name: string | null };
  readonly route: {
    readonly nodes: readonly string[];
    readonly choices: Readonly<Record<string, string>>;
    readonly values: Readonly<Record<string, unknown>>;
  };
  readonly refused: { readonly node: string; readonly message: string } | null;
  readonly steps: readonly TrialStep[];
  readonly rejected: {
    readonly target: string;
    readonly resubmit: 'restart' | 'resume';
    readonly reset: readonly string[];
    readonly candidates?: readonly string[];
  } | null;
}

/** What `POST /process/types/:type/draft` answers: a checked diagram with one line per change, or the question to ask. */
export interface Draft {
  readonly graph?: FlowGraph;
  readonly issues: readonly FlowIssue[];
  readonly changes: readonly string[];
  readonly question?: string;
}

export interface SampleDoc {
  readonly id: string;
  readonly number: string | null;
  readonly createdAt: string | null;
  readonly createdByName: string | null;
  readonly values?: Readonly<Record<string, string | number | boolean>>;
}

const enc = encodeURIComponent;

export const useTypeFlow = (type: string) =>
  useListData<{ data: TypeFlow }>(`approvals/types/${enc(type)}/flow`);

export const useFlowRows = () =>
  useListData<{ data: readonly FlowRow[] }>('process/types', {
    keepPreviousData: true,
  });

export const useSuggestions = (type: string, enabled: boolean) =>
  useListData<{ data: readonly Suggestion[] }>(
    enabled ? `process/suggestions?type=${enc(type)}` : '',
  );

export const useRoleHolders = (type: string) =>
  useListData<{ data: RoleHolders }>(`process/types/${enc(type)}/roleHolders`);

export const useFlowVersions = (type: string, enabled: boolean) =>
  useListData<{ data: readonly FlowVersionRow[] }>(
    enabled ? `approvals/types/${enc(type)}/flowVersions` : '',
  );

export const useSampleDocs = (type: string, enabled: boolean) =>
  useListData<{ data: readonly SampleDoc[] }>(
    enabled ? `process/types/${enc(type)}/sampleDocuments?limit=5` : '',
  );

const key = (): string => operationKey();

/** Saves the whole diagram as the next version (409 FLOW_CONFLICT when someone saved meanwhile, 400 FLOW_INVALID). */
export function useFlowApi(type: string) {
  const api = useApiClient();
  const put = (json: Record<string, unknown>) =>
    api.request<{ data: { version: number; flowId: string } }>({
      path: `approvals/types/${enc(type)}/flow`,
      method: 'PUT',
      json,
      headers: { 'Idempotency-Key': key() },
    });
  return {
    save: (definition: FlowGraph, expectedVersion: number) =>
      put({ definition, expectedVersion }),
    /** "Cần duyệt": whether documents of the type go through the flow at all (the diagram stays as it is). */
    setActive: (active: boolean, expectedVersion: number) =>
      put({ active, expectedVersion }),
    /** "Tả bằng lời": nothing is saved; `at` says where on the diagram, `graph` is the diagram on the page. */
    draft: (body: { text: string; at?: string; graph: FlowGraph }) =>
      api.request<{ data: Draft }>({
        path: `process/types/${enc(type)}/draft`,
        method: 'POST',
        json: body,
        headers: { 'Idempotency-Key': key() },
      }),
    trial: (body: {
      definition: FlowGraph;
      values?: Record<string, unknown>;
      documentId?: string;
      rejectAt?: string;
    }) =>
      api.request<{ data: Trial }>({
        path: `process/types/${enc(type)}/resolve`,
        method: 'POST',
        json: body,
        headers: { 'Idempotency-Key': key() },
      }),
  };
}
