import { ApiClientError, useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { createElement, useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';

import { useSettingsData, useSettingsLeave } from '../hooks.js';
import { errorDetails } from '../user-admin/model.js';
import { refreshBrand } from '../../../lib/brand-theme.js';
import { keyExists } from './row-text.js';
import { useErrorWords } from './words.js';
import { useCompanyItem } from '#lib/features';

const BRAND_FIELDS: ReadonlySet<string> = new Set([
  'companyLogo',
  'companyName',
]);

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

/** How a tab names itself in the words the form says, and which group a field belongs to. */
export interface AccountingFormOptions {
  /** The tab's name as the toast says it ("Công ty": "Đã lưu 2 ô của tab Công ty"). */
  readonly tab?: string;
  /** The group of a field, by the group's title: the save bar and the leave question name the groups with changes. */
  readonly groupOf?: (field: string) => string | undefined;
  /** One sentence on what the saved change does, from the fields that changed; the toast shows it under "Đã lưu …". */
  readonly consequence?: (fields: readonly string[]) => string | undefined;
  /** Rows of the tab that another record holds (the company's rows on Thiết lập kế toán). */
  readonly also?: SecondRecord;
  /** Where the toast's "Xem nhật ký" goes, when the tab has its own Nhật ký (the company); the accounting trail otherwise. */
  readonly logPath?: string;
}

/**
 * A second record on the same form: its `fields` are read from and saved to its own address. The page keeps one save bar,
 * one "Hoàn tác" and one leave question over both.
 */
export interface SecondRecord {
  readonly path: string;
  readonly fields: readonly string[];
  readonly body: (draft: Draft) => Record<string, unknown>;
  /** False while the viewer may not read it: nothing is asked and its rows are not drawn. */
  readonly active?: boolean;
}

/** What one address saves: the draft's fields that belong to it. */
interface Part {
  readonly path: string;
  readonly body: (draft: Draft) => Record<string, unknown>;
  readonly draft: Draft;
}

const TOAST_MS = 10_000;
const TOAST_ID = 'accounting-settings-saved';

const OWN_ITEM: Readonly<Record<string, string>> = {
  'settings/stock': 'stock.settings',
  'settings/system': 'erp.systemSettings',
  'settings/buying': 'purchasing.settings',
  'settings/selling': 'sales.settings',
  'settings/manufacturing': 'manufacturing.settings',
};
const LOG_PATH = '/settings/audit/events?module=accounting';

/**
 * The state of one settings tab of Kế toán (docs/design/accounting-ui.md, "Dòng đã sửa và thanh lưu"): the saved values,
 * the draft over them (a value put back to the saved one leaves the draft), the save, **every** refusal of a save with
 * the field it belongs to, and the way back after a save (the toast's "Hoàn tác" sends the values from before, in one save
 * of its own). The tab asks before it is left with something unsaved, and that question can save first.
 */
export function useAccountingForm(
  path: string,
  /** The body of the PUT for the fields of the draft. */
  body: (draft: Draft) => Record<string, unknown>,
  options: AccountingFormOptions = {},
) {
  const { t, i18n } = useTranslation();
  const hasKey = keyExists(t);
  const api = useApiClient();
  const navigate = useNavigate();
  const toaster = useToaster();
  const words = useErrorWords();
  const companyItem = useCompanyItem();
  const byCompany = useCan({
    resource: { type: 'settings', id: companyItem },
    action: 'update',
  }).can;
  // Kho's settings and the number settings have an item of their own; the server takes either (routes/erp-settings.ts).
  const byOwn = useCan({
    resource: { type: 'settings', id: OWN_ITEM[path] ?? companyItem },
    action: 'update',
  }).can;
  const canUpdate = byCompany || byOwn;
  const main = useSettingsData<{ data: Draft }>(path);
  const also = options.also;
  const withAlso = also !== undefined && also.active !== false;
  const second = useSettingsData<{ data: Draft }>(also?.path ?? path, {
    active: withAlso,
  });
  const secondFields = also?.fields.join(',');
  const merged = useMemo((): Draft | undefined => {
    const own = main.data?.data;
    if (!own || !withAlso) return own;
    const other = second.data?.data;
    if (!other) return undefined;
    const values: Draft = { ...own };
    for (const field of secondFields?.split(',') ?? [])
      values[field] = other[field] ?? null;
    return values;
  }, [main.data, second.data, withAlso, secondFields]);
  const request = withAlso
    ? {
        error: main.error ?? second.error,
        reload: () => {
          main.reload();
          second.reload();
        },
      }
    : { error: main.error, reload: main.reload };
  const [draft, setDraft] = useState<Draft>({});
  const [saving, setSaving] = useState(false);
  const [problems, setProblems] = useState<
    readonly (Problem & { field: string })[]
  >([]);
  const [general, setGeneral] = useState<string>();
  // Counts the refusals, so the frame knows a new one has to be scrolled to even when the fields are the same.
  const [refusals, setRefusals] = useState(0);
  const current = merged;
  const value = (name: string): Value =>
    name in draft ? draft[name]! : (current?.[name] ?? null);
  const set = (name: string, next: Value): void => {
    // A field's refusal goes as soon as its value changes.
    setProblems((old) =>
      old.some((problem) => problem.field === name)
        ? old.filter((problem) => problem.field !== name)
        : old,
    );
    setGeneral(undefined);
    setDraft((now) => {
      const rest = { ...now };
      if (same(next, current?.[name])) delete rest[name];
      else rest[name] = next;
      return rest;
    });
  };
  const dirty = Object.keys(draft).length > 0;
  const changedFields = Object.keys(draft);
  const groupNames = [
    ...new Set(
      changedFields.flatMap((field) => {
        const group = options.groupOf?.(field);
        return group ? [group] : [];
      }),
    ),
  ];
  const discard = useCallback(() => {
    setDraft({});
    setProblems([]);
    setGeneral(undefined);
  }, []);

  /** The draft cut by the address each field is saved to; an address with nothing changed is not called. */
  const partsOf = (changes: Draft): Part[] => {
    const own: Draft = {};
    const other: Draft = {};
    for (const [field, next] of Object.entries(changes))
      (withAlso && also.fields.includes(field) ? other : own)[field] = next;
    return [
      ...(Object.keys(own).length ? [{ path, body, draft: own }] : []),
      ...(also && Object.keys(other).length
        ? [{ path: also.path, body: also.body, draft: other }]
        : []),
    ];
  };

  /** The words of a refusal under each field it names. */
  const refusalsOf = (
    error: ApiClientError,
    sent: Draft,
  ): (Problem & { field: string })[] => {
    const mapped: (Problem & { field: string })[] = [];
    for (const violation of errorDetails(error).violations) {
      if (mapped.some((problem) => problem.field === violation.field)) continue;
      // A value the schema refused: an empty required field, or one that is not of the field's kind.
      const text = hasKey(`accounting.refusals.${violation.reason}`)
        ? t(`accounting.refusals.${violation.reason}`)
        : violation.reason === 'INVALID_INPUT' ||
            error.reason === 'INVALID_INPUT'
          ? t(
              sent[violation.field] === ''
                ? 'accounting.errors.required'
                : 'accounting.errors.invalid',
            )
          : i18n.exists(`docs.errors.${violation.reason || error.reason}`)
            ? // A refusal may carry numbers its words use ("đang có 9").
              t(
                `docs.errors.${violation.reason || error.reason}`,
                errorDetails(error).metadata,
              )
            : words(error);
      mapped.push({ field: violation.field, text });
    }
    return mapped;
  };

  /** The way back: the values from before, sent to each address that saved. */
  const undo = async (saved: readonly Part[], count: number): Promise<void> => {
    try {
      for (const part of saved)
        await api.request({
          path: part.path,
          method: 'PUT',
          json: part.body(part.draft),
        });
      request.reload();
      toaster.show({
        id: TOAST_ID,
        type: 'success',
        title: t('accounting.form.undone', { count }),
      });
    } catch (error) {
      request.reload();
      toaster.show({
        id: TOAST_ID,
        type: 'error',
        title: t('accounting.form.undoFailed'),
        description: words(error),
      });
    }
  };

  const announce = (saved: readonly Part[], fields: readonly string[]) => {
    const tab = options.tab ?? '';
    const consequence =
      options.consequence?.(fields) ?? t('accounting.form.consequence');
    toaster.show({
      id: TOAST_ID,
      type: 'success',
      title: t('accounting.form.saved', { count: fields.length, tab }),
      description: createElement(
        'span',
        { className: 'flex flex-col gap-1' },
        createElement('span', null, consequence),
        createElement(
          'button',
          {
            type: 'button',
            className:
              'w-fit text-left text-primary underline-offset-4 hover:underline',
            onClick: () => void navigate(options.logPath ?? LOG_PATH),
          },
          t('accounting.form.openLog'),
        ),
      ),
      duration: TOAST_MS,
      action: {
        label: t('accounting.form.undo'),
        onClick: () => void undo(saved, fields.length),
      },
    });
  };

  const save = async (): Promise<boolean> => {
    const before = current;
    setSaving(true);
    setProblems([]);
    setGeneral(undefined);
    // Each part saves on its own: what one address took stays saved when the other refuses.
    const saved: Part[] = [];
    const fields: string[] = [];
    const refused: (Problem & { field: string })[] = [];
    let failure: string | undefined;
    let answered = false;
    try {
      for (const part of partsOf(draft)) {
        try {
          await api.request({
            path: part.path,
            method: 'PUT',
            json: part.body(part.draft),
          });
        } catch (error) {
          if (!(error instanceof ApiClientError)) {
            // The request never got an answer: nothing was refused, nothing is lost.
            failure ??= t('accounting.form.network');
            continue;
          }
          answered = true;
          const mapped = refusalsOf(error, part.draft);
          refused.push(...mapped);
          if (mapped.length === 0) failure ??= words(error);
          continue;
        }
        const names = Object.keys(part.draft);
        const previous: Draft = {};
        for (const name of names) previous[name] = before?.[name] ?? null;
        saved.push({ ...part, draft: previous });
        fields.push(...names);
      }
      if (fields.length) {
        setDraft((now) =>
          Object.fromEntries(
            Object.entries(now).filter(([name]) => !fields.includes(name)),
          ),
        );
        request.reload();
        // The name and logo are the sign-in page's too (client/lib/brand-theme.ts).
        if (fields.some((name) => BRAND_FIELDS.has(name))) void refreshBrand();
        announce(saved, fields);
      }
      setProblems(refused);
      setGeneral(failure);
      if (answered) setRefusals((count) => count + 1);
      return refused.length === 0 && failure === undefined;
    } finally {
      setSaving(false);
    }
  };

  const summary = groupNames.length
    ? t('accounting.form.leaveSummaryGroups', {
        count: changedFields.length,
        groups: groupNames.join(', '),
      })
    : t('accounting.form.leaveSummary', { count: changedFields.length });
  const leave = useSettingsLeave(dirty && canUpdate, saving, discard, {
    save,
    summary,
  });

  /** The message under a field, when the last save was refused on it. */
  const error = (name: string): string | undefined =>
    problems.find((problem) => problem.field === name)?.text;
  /** The value a field had when the page loaded: what "Đã sửa" strikes through. */
  const previous = (name: string): Value => current?.[name] ?? null;
  return {
    request,
    current,
    draft,
    canUpdate,
    value,
    set,
    dirty,
    saving,
    /** Every field the last save refused, in the order the server gave them. */
    problems,
    /** A refusal that belongs to no field, or a network failure. */
    general,
    refusals,
    save,
    discard,
    error,
    changed: (name: string): boolean => name in draft,
    previous,
    changedFields,
    groupNames,
    leave,
  };
}
