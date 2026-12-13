/**
 * Saves the design drawer's draft as the flows the server keeps (`approvals/flows`): the lanes that changed are patched
 * with their version, new lanes are created, lanes taken out are deleted or, when a document ran them, paused, and the
 * order of the cases is put. One operation key per request, new for every press of "Lưu luồng"; the calls run one after
 * the other, so a refusal stops at the lane that was refused and the drawer reloads what was saved.
 */
import { createUuid, useApiClient } from '@nocobase/app-client';

import { useFlowPatch } from './flow-patch.js';
import {
  laneChanged,
  definitionOf,
  type Draft,
  type Lane,
} from './design-model.js';
import { toDefinition, type FlowListItem } from './flow-model.js';

const key = (): string => `${Date.now()}.${createUuid()}`;

export function useSaveDraft(type: string) {
  const api = useApiClient();
  const patch = useFlowPatch();
  return async function save(
    draft: Draft,
    saved: readonly FlowListItem[],
    titleOf: (lane: Lane) => string,
  ): Promise<void> {
    const byId = new Map(saved.map((flow) => [flow.id, flow]));
    const post = <T>(
      path: string,
      json: Record<string, unknown>,
      method: 'POST' | 'PUT' | 'DELETE' = 'POST',
    ) =>
      api.request<T>({
        path,
        method,
        ...(method === 'DELETE' ? {} : { json }),
        headers: { 'Idempotency-Key': key() },
      });
    let existingDefault = saved.find((flow) => flow.isDefault);
    const ids: string[] = [];
    for (const lane of draft.lanes) {
      const title = titleOf(lane).slice(0, 200);
      const definition = toDefinition(definitionOf(lane));
      let target = lane.id ? byId.get(lane.id) : undefined;
      if (!target && lane.isDefault) {
        if (!existingDefault) {
          const created = await post<{ data: { id: string } }>(
            `approvals/types/${encodeURIComponent(type)}/defaultFlow`,
            {},
          );
          existingDefault = (
            await api.request<{ data: FlowListItem }>({
              path: `approvals/flows/${encodeURIComponent(created.data.id)}`,
            })
          ).data;
        }
        target = existingDefault;
      }
      if (target) {
        const changed = !lane.id || laneChanged(lane, byId);
        if (changed || !target.active)
          await patch(target, { title, definition, active: true });
        if (!lane.isDefault) ids.push(target.id);
        continue;
      }
      const created = await post<{ data: { id: string } }>('approvals/flows', {
        type,
        title,
        definition,
      });
      ids.push(created.data.id);
    }
    const kept = new Set(draft.lanes.map((lane) => lane.id).filter(Boolean));
    for (const flow of saved) {
      if (flow.isDefault || kept.has(flow.id) || !flow.active) continue;
      try {
        await post(
          `approvals/flows/${encodeURIComponent(flow.id)}`,
          {},
          'DELETE',
        );
      } catch {
        // A flow a document ran cannot be deleted: it is paused and leaves the order.
        await patch(flow, { active: false });
      }
    }
    if (ids.length > 0)
      await post(
        `approvals/types/${encodeURIComponent(type)}/flowOrder`,
        { ids },
        'PUT',
      );
  };
}
