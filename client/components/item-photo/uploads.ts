import { SubmissionController, type useApiClient } from '@nocobase/app-client';
import { useEffect, useSyncExternalStore } from 'react';

import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

type Api = ReturnType<typeof useApiClient>;

/**
 * The pictures on their way to an item. A picture outlives the form that chose it (an item is saved first, its picture
 * sent after), so a failed send stays here: the item's screen shows it with "Tải lại", which retries under the same
 * operation key.
 */
export interface PendingPhoto {
  readonly file: File;
  readonly url: string;
  readonly status: 'sending' | 'failed';
}

const pending = new Map<string, PendingPhoto>();
const controllers = new Map<string, SubmissionController>();
/** The file id sent ('' removed) since the item's record was last read. */
const sent = new Map<string, string>();
const listeners = new Set<() => void>();
const publish = (): void => {
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** An address for a picture held in the browser; empty where the browser has none (a test document). */
export const previewUrl = (file: File): string =>
  typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : '';

const imagePath = (itemId: string): string =>
  `documents/item/records/${encodeURIComponent(itemId)}/image`;

export function forgetPhoto(itemId: string): void {
  const held = pending.get(itemId);
  if (held?.url) URL.revokeObjectURL?.(held.url);
  pending.delete(itemId);
  controllers.delete(itemId);
  publish();
}

/** Sends the picture; resolves to whether it arrived. The item itself is already saved either way. */
export async function sendPhoto(
  api: Api,
  itemId: string,
  file: File,
): Promise<boolean> {
  const before = pending.get(itemId);
  if (before?.status === 'sending') return false;
  if (before && before.file !== file) forgetPhoto(itemId);
  const url = pending.get(itemId)?.url ?? previewUrl(file);
  pending.set(itemId, { file, url, status: 'sending' });
  publish();
  const controller = controllers.get(itemId) ?? new SubmissionController();
  controllers.set(itemId, controller);
  const path = imagePath(itemId);
  try {
    const stored = await controller.run(
      { path, name: file.name, size: file.size },
      (key, signal) => {
        const body = new FormData();
        body.append('file', file);
        return api.request<{ data: { imageFileId: string } }>({
          path,
          method: 'POST',
          body,
          headers: { 'Idempotency-Key': key },
          signal,
        });
      },
    );
    if (!stored) return false;
    sent.set(itemId, stored.data.imageFileId);
    forgetPhoto(itemId);
    announceDataChange({ scopes: ['documents/item'] });
    return true;
  } catch (error) {
    settleSubmission(controller, error);
    pending.set(itemId, { file, url, status: 'failed' });
    publish();
    return false;
  }
}

export async function removePhoto(api: Api, itemId: string): Promise<void> {
  await api.request({ path: imagePath(itemId), method: 'DELETE' });
  sent.set(itemId, '');
  forgetPhoto(itemId);
  announceDataChange({ scopes: ['documents/item'] });
}

/**
 * The item's picture as this browser knows it: what is waiting, and the file sent or removed since the record was read
 * (`stored`), which wins until the record says the same.
 */
export function usePhotoState(
  itemId: string,
  stored: string | null | undefined,
): { readonly pending?: PendingPhoto; readonly fileId: string | null } {
  const held = useSyncExternalStore(subscribe, () => pending.get(itemId));
  const newest = useSyncExternalStore(subscribe, () => sent.get(itemId));
  useEffect(() => {
    if (newest !== undefined && (stored ?? '') === newest) sent.delete(itemId);
  }, [itemId, newest, stored]);
  return {
    pending: held,
    fileId: newest !== undefined ? newest || null : (stored ?? null),
  };
}
