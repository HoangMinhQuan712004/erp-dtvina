/**
 * Why a "Duyệt" was refused (bug #316): said in the server's own reason, and kept by task until the next try, so the
 * paper, the Inbox pane and the lists keep saying it after the toast has gone.
 */
import { useSyncExternalStore } from 'react';

import { refusalData } from '#lib/refusal-metadata';

import { refusalOf } from './model.js';

type Translate = (key: string, values?: Record<string, unknown>) => string;

/** The sentence of a refused approval: the approval's own reasons, else the document's. */
export function decideRefusalText(
  error: unknown,
  t: Translate,
  language: string,
): string {
  const { key, reason } = refusalOf(error);
  if (key) return t(key);
  if (!reason) return t('approval.decide.failed');
  const data = refusalData(error);
  // Money arrives as figures.
  for (const name of ['outstanding', 'limit'])
    if (typeof data[name] === 'number')
      data[name] = new Intl.NumberFormat(language).format(data[name]);
  return t(`docs.errors.${reason}`, {
    ...data,
    defaultValue: t('approval.decide.failed'),
  });
}

let refused: ReadonlyMap<string, string> = new Map();
const listeners = new Set<() => void>();

export function setDecideRefused(taskId: string, message?: string): void {
  if (refused.get(taskId) === message) return;
  const next = new Map(refused);
  if (message) next.set(taskId, message);
  else next.delete(taskId);
  refused = next;
  for (const listener of listeners) listener();
}

export const useDecideRefusals = (): ReadonlyMap<string, string> =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => refused,
    () => refused,
  );
