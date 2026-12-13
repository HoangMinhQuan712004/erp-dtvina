import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useApiClient } from '@nocobase/app-client';
import { useNamespace, useTranslation } from '@nocobase/i18n/client';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { buildListPath, useListData } from '#hooks/use-list-data';
import type { Tone } from '#components/tone';

import type { AuditEvent } from '../audit/model.js';

import {
  NUMBERING_SETTINGS,
  typePath,
  type NumberingCondition,
  type NumberingTypeState,
  type NumberingTypeSummary,
  type NumberingReset,
} from './model.js';

/** The module's identity tone (docs/design/visual-language.md), for its tiles and empty states. */
export const NUMBERING_TONE: Tone = 'orange';

export function useNumberingAccess(): { readonly canUpdate: boolean } {
  return {
    canUpdate: useCan({ resource: NUMBERING_SETTINGS, action: 'update' }).can,
  };
}

export function useNumberingTypes() {
  return useListData<{ data: readonly NumberingTypeSummary[] }>(
    'numbering/types',
    { keepPreviousData: true },
  );
}

/** One type's patterns with the number each issues next on `date`, for `unit` when a pattern counts per unit. */
export function useNumberingType(
  type: string | null,
  at: { readonly date?: string; readonly unitId?: string | null } = {},
) {
  return useListData<{ data: NumberingTypeState }>(
    type
      ? buildListPath(typePath(type), {
          date: at.date,
          unitId: at.unitId ?? undefined,
        })
      : 'numbering/types/-',
    { active: Boolean(type), keepPreviousData: true },
  );
}

/**
 * A text the server gives as a translation key (a type's or field's title, a subsystem): translated when the key
 * exists, otherwise shown as written, so a type added later reads as its own name rather than as a missing key.
 */
export function useKnownText(): (key: string, fallback?: string) => string {
  const { t, i18n } = useTranslation();
  // `exists` looks in the namespace the page is rendered in, the one `t` resolves against.
  const namespace = useNamespace();
  return useCallback(
    (key, fallback) =>
      key && i18n.exists(key, namespace ? { ns: namespace } : undefined)
        ? t(key)
        : (fallback ?? key),
    [i18n, namespace, t],
  );
}

/** A type's title: its key translated, or the key itself, or the type's key when it has none. */
export function useTypeTitle(): (summary: {
  readonly title: string;
  readonly type: string;
}) => string {
  const known = useKnownText();
  return useCallback(
    (summary) => known(summary.title, summary.title || summary.type),
    [known],
  );
}

/** The fields a condition can test, from the type's description when the viewer may read the type. */
export interface ConditionField {
  readonly name: string;
  readonly title: string;
  /** The field's type from the description; a condition on a boolean reads Yes or No. */
  readonly type?: string;
  /** The field holds a person's or a unit's id: a condition's value reads as their name. */
  readonly ref?: 'user' | 'unit';
  /** A choice field's values with their names, so a condition picks "Thu tiền" instead of typing `receive`. */
  readonly options?: readonly {
    readonly value: string;
    readonly title: string;
  }[];
}

const KEY_LIKE = /^[A-Za-z][\w-]*(\.[\w-]+)+$/u;

export function useConditionFields(
  type: string | null,
  kind: 'document' | 'catalog' | undefined,
): {
  readonly fields: readonly ConditionField[] | undefined;
  readonly loading: boolean;
} {
  const { t } = useTranslation();
  const known = useKnownText();
  // Reading the description needs view on the type (a composite grant the client cannot ask about); a 403 leaves the
  // editor with a plain field-name box.
  const description = useListData<{
    data: {
      fields: readonly {
        name: string;
        title: string;
        common: boolean;
        type?: string;
        ref?: 'user' | 'unit';
        options?: readonly { value: string; title: string }[];
      }[];
    };
  }>(type ? `documents/${encodeURIComponent(type)}` : 'documents/-', {
    active: Boolean(type),
  });
  const fields = useMemo(() => {
    if (description.error || !description.data) return undefined;
    const own = description.data.data.fields
      .filter((field) => !field.common)
      .map((field) => ({
        name: field.name,
        // An untranslated key (`accounting.dimension.fields.cell.x`) is no name for a person: the field's own name then.
        title: known(
          field.title,
          !field.title || KEY_LIKE.test(field.title) ? field.name : field.title,
        ),
        type: field.type,
        ...(field.ref ? { ref: field.ref } : {}),
        ...(field.options?.length
          ? {
              options: field.options.map((option) => ({
                value: option.value,
                title: known(option.title, option.value),
              })),
            }
          : {}),
      }));
    // A document's unit and reference number are conditions too (numbering.md, "Áp dụng khi").
    return kind === 'document'
      ? [
          ...own,
          {
            name: 'unitId',
            title: t('numbering.admin.fields.unitId'),
            ref: 'unit' as const,
          },
          {
            name: 'referenceNo',
            title: t('numbering.admin.fields.referenceNo'),
          },
        ]
      : own;
  }, [description.data, description.error, kind, known, t]);
  return {
    fields,
    loading: Boolean(type) && !description.data && !description.error,
  };
}

/** How a counter's period reads: "year 2026", "11/2026", "21/11/2026" or "one running count". */
export function usePeriodLabel(): (
  reset: NumberingReset,
  periodKey: string,
) => string {
  const { t, i18n } = useTranslation();
  return useCallback(
    (reset, periodKey) => {
      const [year, month, day] = periodKey.split('-');
      if (reset === 'never' || !year) return t('numbering.admin.period.never');
      if (reset === 'year') return t('numbering.admin.period.year', { year });
      if (reset === 'month' || !day)
        return t('numbering.admin.period.month', { year, month });
      const date = new Intl.DateTimeFormat(i18n.language, {
        dateStyle: 'short',
        timeZone: 'UTC',
      }).format(new Date(`${periodKey}T12:00:00Z`));
      return t('numbering.admin.period.day', { date });
    },
    [t, i18n.language],
  );
}

/** How a condition's value reads: a person's or unit's name, Yes or No, or the value as written when nothing names it. */
export type ValueLabel = (field: string, value: string) => string;

/**
 * Names for the values conditions hold: the ids of person and unit fields are read from the type's choices
 * (`GET documents/:type/options/:field?ids=`, the endpoint its own filter uses), booleans read Yes or No. Without the
 * type's description, or for a value it does not know, the value shows as written.
 */
export function useValueLabels(
  type: string | null,
  fields: readonly ConditionField[] | undefined,
  conditions: readonly Pick<NumberingCondition, 'field' | 'value'>[],
): ValueLabel {
  const { t } = useTranslation();
  const api = useApiClient();
  const wanted = useMemo(() => {
    const ids = new Map<string, Set<string>>();
    for (const condition of conditions) {
      const field = fields?.find((item) => item.name === condition.field);
      if (!field?.ref) continue;
      const values = Array.isArray(condition.value)
        ? condition.value
        : [condition.value];
      for (const value of values)
        if (typeof value === 'string' && value)
          ids.set(field.name, (ids.get(field.name) ?? new Set()).add(value));
    }
    return [...ids].map(([field, set]) => ({ field, ids: [...set].sort() }));
  }, [conditions, fields]);
  const key = JSON.stringify([type, wanted]);
  const [names, setNames] = useState<{
    key: string;
    names: Readonly<Record<string, Readonly<Record<string, string>>>>;
  }>();
  useEffect(() => {
    if (!type || !wanted.length) return;
    let current = true;
    void Promise.all(
      wanted.map(async ({ field, ids }) => {
        const response = await api
          .request<{ data: readonly { id: string; name: string }[] }>({
            path: buildListPath(
              `documents/${encodeURIComponent(type)}/options/${encodeURIComponent(field)}`,
              { ids: ids.slice(0, 100).join(',') },
            ),
            method: 'GET',
          })
          .catch(() => undefined);
        return [
          field,
          Object.fromEntries(
            (response?.data ?? []).map((option) => [option.id, option.name]),
          ),
        ] as const;
      }),
    ).then((entries) => {
      if (current) setNames({ key, names: Object.fromEntries(entries) });
    });
    return () => {
      current = false;
    };
  }, [api, key, type, wanted]);
  const known = names?.key === key ? names.names : undefined;
  return useCallback(
    (field, value) => {
      const described = fields?.find((item) => item.name === field);
      if (
        described?.type === 'boolean' &&
        (value === 'true' || value === 'false')
      )
        return t(`numbering.admin.values.${value}`);
      const option = described?.options?.find((item) => item.value === value);
      if (option) return option.title;
      return known?.[field]?.[value] ?? value;
    },
    [fields, known, t],
  );
}

const HISTORY_LIMIT = 60;

/** The change log of one numbering type, shared by this drawer and the count on a pattern's drawer. */
export function useNumberingHistory(type: string | undefined) {
  const api = useApiClient();
  return useQuery({
    queryKey: ['numbering-history', type],
    enabled: Boolean(type),
    queryFn: async ({ signal }) =>
      (
        await api.request<{ data: AuditEvent[] }>({
          path: 'audit/events',
          query: { module: 'numbering', q: type, pageSize: HISTORY_LIMIT },
          signal,
        })
      ).data.filter(
        (event) =>
          event.objectId === type || event.objectLabel?.startsWith(`${type}:`),
      ),
  });
}
