import { ApiClientError, useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useState } from 'react';

import { useSettingsData, useSettingsLeave } from '../hooks.js';
import { errorDetails } from '../user-admin/model.js';
import { useErrorWords } from './words.js';

export type Value = string | number | boolean | null;
export type Draft = Record<string, Value>;

/** How a value is compared with the saved one: empty text, nothing and zero-length are the same "empty". */
const same = (a: Value | undefined, b: Value | undefined): boolean =>
  (a === '' || a === null || a === undefined ? '' : String(a)) ===
  (b === '' || b === null || b === undefined ? '' : String(b));

export const asText = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number'
      ? String(value)
      : '';

export interface Problem {
  readonly field?: string;
  readonly text: string;
}

/**
 * The state of one settings tab of Kế toán (docs/design/accounting-ui.md, section 3): the saved values, the draft over
 * them (a value put back to the saved one leaves the draft), the save and the answer of a refused save. The tab asks
 * before it is left with something unsaved (`useSettingsLeave`).
 */
export function useAccountingForm(
  path: string,
  /** The body of the PUT for the fields of the draft. */
  body: (draft: Draft) => Record<string, unknown>,
) {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const words = useErrorWords();
  const canUpdate = useCan({
    resource: { type: 'settings', id: 'accounting.settings' },
    action: 'update',
  }).can;
  const request = useSettingsData<{ data: Draft }>(path);
  const [draft, setDraft] = useState<Draft>({});
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<Problem>();
  const current = request.data?.data;
  const value = (name: string): Value =>
    name in draft ? draft[name]! : (current?.[name] ?? null);
  const set = (name: string, next: Value): void => {
    setProblem((old) => (old?.field === name ? undefined : old));
    setDraft((now) => {
      const rest = { ...now };
      if (same(next, current?.[name])) delete rest[name];
      else rest[name] = next;
      return rest;
    });
  };
  const dirty = Object.keys(draft).length > 0;
  const discard = useCallback(() => {
    setDraft({});
    setProblem(undefined);
  }, []);
  const leave = useSettingsLeave(dirty && canUpdate, saving, discard);
  const save = async (): Promise<boolean> => {
    setSaving(true);
    setProblem(undefined);
    try {
      await api.request({
        path,
        method: 'PUT',
        json: body(draft),
      });
      setDraft({});
      request.reload();
      toaster.show({ type: 'success', title: t('accounting.saved') });
      return true;
    } catch (error) {
      const first = errorDetails(error).violations[0];
      const field = first?.field;
      // A value the schema refused: an empty required field, or one that is not of the field's kind.
      const text =
        error instanceof ApiClientError && error.reason === 'INVALID_INPUT'
          ? t(
              field !== undefined && draft[field] === ''
                ? 'accounting.errors.required'
                : 'accounting.errors.invalid',
            )
          : words(error);
      setProblem({ ...(field ? { field } : {}), text });
      return false;
    } finally {
      setSaving(false);
    }
  };
  /** The message under a field, when the last save was refused on it. */
  const error = (name: string): string | undefined =>
    problem?.field === name ? problem.text : undefined;
  return {
    request,
    current,
    draft,
    canUpdate,
    value,
    set,
    dirty,
    saving,
    problem,
    save,
    discard,
    error,
    leave,
  };
}
