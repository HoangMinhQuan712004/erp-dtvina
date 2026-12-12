import { useApiClient } from '@nocobase/app-client';

import { useSubmissions } from '#hooks/use-submissions';

import type { FlowListItem } from './flow-model.js';

/**
 * Saves a change to a flow (`PATCH approvals/flows/:id`) with the flow's current version and one operation key per
 * flow and version, so a retried click is one write (submission.md). The caller reads the answer's refusal.
 */
export function useFlowPatch(): (
  flow: Pick<FlowListItem, 'id' | 'version'>,
  json: Record<string, unknown>,
) => Promise<unknown> {
  const api = useApiClient();
  const submissions = useSubmissions();
  return (flow, json) => {
    const body = { ...json, expectedVersion: flow.version };
    return submissions.run(flow.id, String(flow.version), body, (key, signal) =>
      api.request({
        path: `approvals/flows/${encodeURIComponent(flow.id)}`,
        method: 'PATCH',
        json: body,
        headers: { 'Idempotency-Key': key },
        signal,
      }),
    );
  };
}
