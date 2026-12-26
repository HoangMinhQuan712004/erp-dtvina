import type { useApiClient } from '@nocobase/app-client';

import type { DocumentTypeDescription } from '#components/document-list';
import { recordPath } from '#components/record-page/model';
import { operationKey } from '#lib/server-clock';

import {
  changesOf,
  draftOf,
  type CatalogDraft,
} from '../../catalogs/form-model.js';

/**
 * Puts every line back on a draft whose confirmation was refused (#308): confirming writes the ticked lines first, and
 * the others may leave the paper only when it goes through. The record is read again for its new mark.
 */
export async function restoreLines(
  api: ReturnType<typeof useApiClient>,
  description: DocumentTypeDescription,
  type: string,
  id: string,
  lines: CatalogDraft['lines'],
): Promise<void> {
  const path = recordPath(type, id);
  const { data } = await api.request<{ data: Record<string, unknown> }>({
    path,
  });
  const base = draftOf(description, data);
  const body = changesOf(description, base, { ...base, lines });
  if (!body) return;
  await api.request({
    path,
    method: 'PATCH',
    json: body,
    headers: { 'Idempotency-Key': operationKey() },
  });
}
