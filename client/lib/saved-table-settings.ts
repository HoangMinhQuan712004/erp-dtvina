import type { ApiClient } from '@nocobase/app-client';

/**
 * Application change (.agents/rules/performance.md, "Opening a record in one round"): every saved column and drawer
 * setting of the signed-in person in one read (`GET me/savedTableSettings`), made once per session, so no table or
 * drawer waits for a read of its own. `undefined` when it cannot be read: the caller then asks for its own.
 */
type Saved = Map<string, unknown>;

let all: Promise<Saved | undefined> | undefined;

export function loadSavedSettings(api: ApiClient): Promise<Saved | undefined> {
  all ??= api
    .request<{ data: Record<string, unknown> }>({
      path: 'me/savedTableSettings',
    })
    .then((answer) => new Map(Object.entries(answer.data)))
    .catch(() => {
      all = undefined;
      return undefined;
    });
  return all;
}

export function forgetSavedSettings(): void {
  all = undefined;
}
