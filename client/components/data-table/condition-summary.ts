import { useTranslation } from '@nocobase/i18n/client';
import { useMemo } from 'react';

import type { DateRangePresetGroup } from '#components/date-range-panel';
import { dayOf, useRangeText } from '#lib/day-format';

import {
  choiceLabelOf,
  listOf,
  useOperatorLabel,
  type ConditionRowState,
} from './condition-hooks.js';
import {
  PERIOD_GROUPS,
  periodRange,
  type PeriodGroup,
  type PeriodName,
} from './date-periods.js';
import {
  categoryOf,
  operatorsOf,
  type DataTableFilterField,
  type FilterOp,
} from './filter-model.js';

/*
 * What the advanced filter's chips and editors need to know about a condition, apart from the components
 * (docs/design/table.md, "Lọc nâng cao", redone 2026-11-22).
 */

/**
 * The comparisons a person picks from. On a date field "in the range" stands for both a ready-made range and days
 * picked on the calendar (`period` and `between`): which of the two is the value's business, not a separate choice.
 */
export function pickableOperators(
  field: DataTableFilterField,
): readonly FilterOp[] {
  const ops = operatorsOf(field);
  return categoryOf(field) === 'date' && ops.includes('period')
    ? ops.filter((op) => op !== 'between')
    : ops;
}

/** Whether the editor needs the room of the ready-made ranges and the calendar. */
export function editorIsWide(
  field: DataTableFilterField | undefined,
  row: ConditionRowState | undefined,
): boolean {
  return Boolean(
    field &&
    categoryOf(field) === 'date' &&
    (row?.op === 'period' || row?.op === 'between'),
  );
}

export interface ConditionSummary {
  readonly field: string;
  /** The comparison, when it is not the field's usual one. */
  readonly op?: string;
  /** The value as the chip shows it: two choices, then "+3". */
  readonly value: string;
  /** The whole condition in words, for the chip's accessible name. */
  readonly full: string;
}

/**
 * What a chip says: the field, the comparison when it is not the field's usual one, and the value in words — the
 * ticked choices (two, then "+3"), a range's name or its days, a typed text.
 */
export function useConditionSummary(): (
  field: DataTableFilterField,
  row: ConditionRowState,
) => ConditionSummary {
  const { t, i18n } = useTranslation();
  const opLabel = useOperatorLabel();
  const rangeText = useRangeText();
  const dayFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
    [i18n.language],
  );
  return (field, row) => {
    const category = categoryOf(field);
    const usual = pickableOperators(field)[0];
    const op = row.op;
    if (op === 'empty' || op === 'notEmpty') {
      const value = opLabel(field, op);
      return { field: field.label, value, full: `${field.label}: ${value}` };
    }
    // A number always shows how it compares ("Failed greater than 0"), unless it is equal.
    const quiet =
      (category === 'number' ? op === 'eq' : op === usual) ||
      (op === 'between' && usual === 'period') ||
      category === 'boolean';
    const opText = op && !quiet ? opLabel(field, op) : undefined;
    let value = '';
    let full = '';
    if (op === 'in' || op === 'notIn') {
      const names = listOf(row.value).map((item) =>
        choiceLabelOf(field, item, t('dataTable.filter.me')),
      );
      full = names.join(', ');
      value =
        names.length > 2
          ? t('dataTable.filter.andMore', {
              names: names.slice(0, 2).join(', '),
              count: names.length - 2,
            })
          : full;
    } else if (category === 'boolean') {
      value =
        row.value === true
          ? t('dataTable.filter.yes')
          : row.value === false
            ? t('dataTable.filter.no')
            : '';
    } else if (op === 'period' && typeof row.value === 'string') {
      const range = periodRange(row.value as PeriodName);
      value = t(`dataTable.periods.${row.value}`);
      full = `${value} (${rangeText(range.from, range.to)})`;
    } else if (op === 'between') {
      const [from = '', to = ''] = listOf(row.value);
      value = category === 'date' ? rangeText(from, to) : `${from} – ${to}`;
    } else if (category === 'date') {
      const day = dayOf(row.value);
      value = day ? dayFormat.format(day) : '';
    } else if (typeof row.value === 'string') {
      value = row.value;
    }
    full ||= value;
    return {
      field: field.label,
      op: opText,
      value,
      // "Result: Error", or with its comparison a short sentence: "Result is not Error".
      full: opText
        ? `${field.label} ${opText} ${full}`
        : `${field.label}: ${full}`,
    };
  };
}

/** The ready-made ranges a date field offers, with the days each covers today. */
export function usePeriodPresets(
  field?: Pick<DataTableFilterField, 'periodGroups'>,
): DateRangePresetGroup[] {
  const { t } = useTranslation();
  return useMemo(() => {
    const groups =
      field?.periodGroups ?? (Object.keys(PERIOD_GROUPS) as PeriodGroup[]);
    return groups.map((group) => ({
      key: group,
      label: t(`dataTable.periodGroups.${group}`),
      items: PERIOD_GROUPS[group].map((name: PeriodName) => ({
        name,
        label: t(`dataTable.periods.${name}`),
        ...periodRange(name),
      })),
    }));
  }, [field?.periodGroups, t]);
}
