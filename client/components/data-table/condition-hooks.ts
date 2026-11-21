import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { isPeriod, parseDay } from './date-periods.js';
import {
  categoryOf,
  ME,
  type DataTableFilterField,
  type FilterCondition,
  type FilterOp,
  type FilterOption,
  type FilterOptionSource,
} from './filter-model.js';

/** A row of the popover or the phone sheet: a condition that may still be missing its field, operator or value. */
export interface ConditionRowState {
  readonly id: string;
  readonly field?: string;
  readonly op?: FilterOp;
  readonly value?: FilterCondition['value'];
  readonly descendants?: boolean;
}

/** A condition's value as a list of text, for `in`, `notIn` and `between`; empty for anything else. */
export function listOf(value: FilterCondition['value'] | undefined): string[] {
  return Array.isArray(value)
    ? (value as readonly unknown[]).filter(
        (item): item is string => typeof item === 'string',
      )
    : [];
}

/** How long a typed value waits before it applies (table.md, "Tìm trong danh sách", item 6). */
export const TYPING_DELAY_MS = 300;

/** Accent- and case-insensitive text, so "trang thai" finds "Trạng thái" and "d" finds "đ". */
export function foldText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase();
}

/** Whether every typed word is in the label, ignoring accents and case. */
export function matchesText(label: string, query: string): boolean {
  const words = foldText(query).split(/\s+/u).filter(Boolean);
  const folded = foldText(label);
  return words.every((word) => folded.includes(word));
}

/** The operator's name for this kind of field: a day reads "before" and "after", not "less" and "greater". */
export function useOperatorLabel(): (
  field: DataTableFilterField,
  op: FilterOp,
) => string {
  const { t } = useTranslation();
  return (field, op) =>
    categoryOf(field) === 'date'
      ? t(`dataTable.filter.dateOps.${op}`)
      : t(`dataTable.filter.ops.${op}`);
}

/** Labels of searched choices seen in this page load, so a picked person keeps a name after the search changes. */
const sourceLabels = new WeakMap<FilterOptionSource, Map<string, string>>();

function rememberedLabels(source: FilterOptionSource): Map<string, string> {
  let labels = sourceLabels.get(source);
  if (!labels) {
    labels = new Map();
    sourceLabels.set(source, labels);
  }
  return labels;
}

/** Keeps the names of searched choices, such as a list page naming the units in its cells. */
export function rememberChoices(
  source: FilterOptionSource,
  options: readonly FilterOption[],
): void {
  const labels = rememberedLabels(source);
  for (const option of options) labels.set(option.value, option.label);
}

/** The name of each chosen value, as the picker shows it: "Me", a fixed option, or a searched choice seen before. */
export function useChoiceLabel(
  field: DataTableFilterField | undefined,
): (value: string) => string {
  const { t } = useTranslation();
  return useCallback(
    (value: string) => {
      if (value === ME && field?.me) return t('dataTable.filter.me');
      const option = field?.options?.find((entry) => entry.value === value);
      if (option) return option.label;
      return (
        (field?.source && rememberedLabels(field.source).get(value)) ?? value
      );
    },
    [field, t],
  );
}

/**
 * The typed text of a box bound to an applied value: applied once typing pauses for `delay`, at once on Enter or blur,
 * never in the middle of an IME composition.
 */
export function useDelayedText(
  value: string,
  onCommit: (value: string) => void,
  delay: number,
) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  // What this box last applied: when the value comes back as that (trimmed or not), the typed text stays, so typing
  // on while an earlier part applies loses nothing; any other change, such as Back or "Clear", shows the new value.
  const [sent, setSent] = useState(value);
  const [composing, setComposing] = useState(false);
  if (value !== seen) {
    setSeen(value);
    if (value.trim() !== sent.trim()) setText(value);
  }
  const commitRef = useRef(onCommit);
  useEffect(() => {
    commitRef.current = onCommit;
  });
  const pending = text.trim() !== value.trim() || (text === '' && value !== '');
  useEffect(() => {
    if (composing || !pending) return;
    const timer = setTimeout(() => {
      setSent(text);
      commitRef.current(text);
    }, delay);
    return () => clearTimeout(timer);
  }, [text, pending, delay, composing]);
  const flush = () => {
    if (!pending) return;
    setSent(text);
    commitRef.current(text);
  };
  return {
    text,
    inputProps: {
      value: text,
      onChange: (event: { currentTarget: HTMLInputElement }) =>
        setText(event.currentTarget.value),
      onCompositionStart: () => setComposing(true),
      onCompositionEnd: (event: { currentTarget: HTMLInputElement }) => {
        setComposing(false);
        setText(event.currentTarget.value);
      },
      onBlur: flush,
      onKeyDown: (event: {
        key: string;
        nativeEvent: { isComposing: boolean };
        preventDefault: () => void;
      }) => {
        if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        flush();
      },
    },
  };
}

/** The value a row keeps when its operator changes: lists stay lists, single values stay single, the rest resets. */
export function valueForOperator(
  row: ConditionRowState,
  op: FilterOp,
): FilterCondition['value'] {
  const list = (o: FilterOp | undefined) => o === 'in' || o === 'notIn';
  if (list(row.op) && list(op)) return row.value;
  const single = (o: FilterOp | undefined) =>
    o !== undefined &&
    !list(o) &&
    o !== 'between' &&
    o !== 'period' &&
    o !== 'empty' &&
    o !== 'notEmpty';
  if (single(row.op) && single(op)) return row.value;
  return undefined;
}

/** A day as the viewer's language writes it, day/month/year. */
export function useDayFormat(): (day: string) => string {
  const { i18n } = useTranslation();
  const format = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }),
    [i18n.language],
  );
  return (day) => {
    const date = parseDay(day);
    return date ? format.format(date) : day;
  };
}

/** How a date condition reads: a range's name, or its first and last day. */
export function useRangeSummary(): (
  condition: Pick<FilterCondition, 'op' | 'value'> | undefined,
) => string | undefined {
  const { t } = useTranslation();
  const day = useDayFormat();
  return (condition) => {
    if (condition?.op === 'period' && isPeriod(condition.value))
      return t(`dataTable.periods.${condition.value}`);
    if (condition?.op === 'between' && Array.isArray(condition.value)) {
      const [from, to] = condition.value as readonly string[];
      return from === to
        ? day(from)
        : t('dataTable.filter.range', { from: day(from), to: day(to) });
    }
    return undefined;
  };
}
