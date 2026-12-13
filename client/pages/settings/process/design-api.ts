/**
 * What the design drawer reads from `/api/process/*` beyond the type itself (.agents/rules/process.md, "Quy trình duyệt:
 * thiết kế luồng"): the spread of a field, step figures, templates, role hints, and the two read-only answers that
 * follow the draft as it changes: "ai duyệt" for the sample (`resolve`) and the impact on the last 30 days (`impact`).
 */
import { createUuid, useApiClient } from '@nocobase/app-client';
import { useEffect, useRef, useState } from 'react';

import { useListData } from '#hooks/use-list-data';

import { typePath } from './data.js';
import type { FlowCondition, FlowDefinition } from './flow-model.js';

export interface ValueCounts {
  readonly field: string;
  readonly kind: string;
  readonly total: number;
  readonly empty: number;
  readonly values: readonly { value: string; count: number }[];
  readonly buckets?: readonly { from: number; to: number; count: number }[];
  readonly min?: number;
  readonly max?: number;
  readonly topShare: number;
  readonly lowEffect: boolean;
}

export function useValueCounts(type: string, field: string | null) {
  return useListData<{ data: ValueCounts }>(
    field
      ? `${typePath(type)}/valueCounts?field=${encodeURIComponent(field)}`
      : `${typePath(type)}/valueCounts`,
    { active: Boolean(field), keepPreviousData: true },
  );
}

export interface StepStats {
  readonly windowDays: number;
  readonly steps: readonly {
    readonly flowId: string;
    readonly level: number;
    readonly assigneeId: string;
    readonly assigneeName: string | null;
    readonly count: number;
    readonly averageSeconds: number | null;
  }[];
  readonly people: readonly {
    readonly userId: string;
    readonly name: string | null;
    readonly count: number;
    readonly averageSeconds: number | null;
  }[];
}

export function useStepStats(type: string) {
  return useListData<{ data: StepStats }>(`${typePath(type)}/stepStats`, {
    keepPreviousData: true,
  });
}

export interface TemplateReason {
  readonly code: string;
  readonly [key: string]: unknown;
}

export interface Template {
  readonly id: string;
  readonly kind: 'chain' | 'split' | 'head';
  readonly field?: string;
  readonly lowEffect: boolean;
  readonly usage: { readonly types: number; readonly of: number };
  readonly reasons: readonly TemplateReason[];
  readonly flows: readonly {
    readonly key: string;
    readonly isDefault: boolean;
    readonly definition: {
      readonly conditions: readonly FlowCondition[];
      readonly levels: FlowDefinition['levels'];
    };
  }[];
}

export interface Suggestions {
  readonly subsystemTypes: number;
  readonly fields: readonly {
    readonly name: string;
    readonly kind: string;
    readonly total: number;
    readonly topShare: number;
    readonly lowEffect: boolean;
  }[];
  readonly templates: readonly Template[];
}

export function useSuggestions(type: string, active: boolean) {
  return useListData<{ data: Suggestions }>(
    `process/suggestions?type=${encodeURIComponent(type)}`,
    { active },
  );
}

export interface RoleHints {
  readonly after: string;
  readonly ofTypes: number;
  readonly subsystemTypes: number;
  readonly roles: readonly { role: string; types: number; count: number }[];
}

export function useRoleHints(type: string, after: string | null) {
  return useListData<{ data: RoleHints }>(
    after
      ? `process/roleSuggestions?type=${encodeURIComponent(type)}&after=${encodeURIComponent(after)}`
      : 'process/roleSuggestions',
    { active: Boolean(after) },
  );
}

export interface SampleDocument {
  readonly id: string;
  readonly number: string | null;
  readonly createdAt: string | null;
  readonly createdByName: string | null;
  readonly createdById?: string | null;
  readonly values?: Readonly<Record<string, string | number | boolean>>;
}

export interface Impact {
  readonly windowDays: number;
  readonly total: number;
  readonly sampled: number;
  readonly hasCurrent: boolean;
  readonly lanes: readonly { key: string; count: number }[];
  readonly changes: {
    readonly laneChanged: number;
    readonly stepsAdded: number;
    readonly stepsRemoved: number;
    readonly approverChanged: number;
    readonly affected: number;
    readonly unchanged: number;
  } | null;
  readonly examples: readonly {
    readonly id: string;
    readonly number: string | null;
    readonly from: { lane: string | null; steps: readonly string[] };
    readonly to: { lane: string | null; steps: readonly string[] };
  }[];
}

export interface ApproverPreview {
  readonly flow: { id: string; title: string; key?: string } | null;
  readonly submitter?: { id: string; name: string | null };
  readonly levels: readonly {
    readonly index: number;
    readonly title: string;
    readonly status: 'waiting' | 'skipped' | 'error';
    readonly reason?: 'condition' | 'empty';
    readonly groups: readonly {
      readonly mode: string;
      readonly members: readonly {
        readonly id: string;
        readonly name: string | null;
        readonly delegate?: { id: string; name: string | null };
      }[];
    }[];
  }[];
}

/** The lanes as the API takes them (`flows` of `impact` and `resolve`). */
export interface DraftPayload {
  readonly key: string;
  readonly id?: string;
  readonly title: string;
  readonly isDefault: boolean;
  readonly definition: unknown;
}

/**
 * A read-only POST that follows its input: asked again 450 ms after the input stops changing, a newer ask cancels the
 * older one, and the last answer stays on screen while the next is on its way (the page never blinks).
 */
export function useFollowing<T>(
  path: string,
  body: object | null,
  delay = 450,
): { data: T | undefined; error: unknown; pending: boolean } {
  const api = useApiClient();
  const [state, setState] = useState<{
    data: T | undefined;
    error: unknown;
    pending: boolean;
  }>({ data: undefined, error: undefined, pending: false });
  const text = body === null ? null : JSON.stringify(body);
  const latestRef = useRef(0);
  useEffect(() => {
    if (text === null) return;
    const ticket = ++latestRef.current;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setState((old) => ({ ...old, pending: true }));
      api
        .request<{ data: T }>({
          path,
          method: 'POST',
          json: JSON.parse(text) as Record<string, unknown>,
          // A read, but every POST carries an operation key; each ask is its own.
          headers: {
            'Idempotency-Key': `${Date.now()}.${createUuid()}`,
          },
          signal: controller.signal,
        })
        .then(
          (response) => {
            if (ticket === latestRef.current)
              setState({
                data: response.data,
                error: undefined,
                pending: false,
              });
          },
          (error: unknown) => {
            if (controller.signal.aborted || ticket !== latestRef.current)
              return;
            setState((old) => ({ data: old.data, error, pending: false }));
          },
        );
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, path, text, delay]);
  return state;
}
