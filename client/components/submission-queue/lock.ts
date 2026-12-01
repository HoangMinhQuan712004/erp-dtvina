import type { ApiClient, ToastAction } from '@nocobase/app-client';

/**
 * `check_if_locked` (`model/document.py:1110`): the refusal of a save or a step of a document that waits in the queue is a 409
 * `DOCUMENT_LOCKED`; after thirty minutes the server says `unlockable`, and the toast carries Frappe's "Force Unlock" button
 * (`frappe.model.document.unlock_document`).
 */
export function unlockActionOf(
  error: unknown,
  options: {
    readonly api: Pick<ApiClient, 'request'>;
    readonly type: string;
    readonly recordId: string;
    readonly label: string;
    readonly onUnlocked: () => void;
    readonly onFailed: () => void;
  },
): ToastAction | undefined {
  const failure = error as {
    reason?: string;
    payload?: { error?: { metadata?: { unlockable?: unknown } } };
  } | null;
  if (failure?.reason !== 'DOCUMENT_LOCKED') return undefined;
  if (failure.payload?.error?.metadata?.unlockable !== true) return undefined;
  return {
    label: options.label,
    onClick: () => {
      void options.api
        .request({
          path: `documents/${options.type}/records/${encodeURIComponent(options.recordId)}/unlock`,
          method: 'POST',
          json: {},
        })
        .then(options.onUnlocked, options.onFailed);
    },
  };
}
