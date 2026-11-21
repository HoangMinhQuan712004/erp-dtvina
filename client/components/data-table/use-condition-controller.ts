import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import type { ConditionRowState } from './condition-hooks.js';
import {
  isComplete,
  MAX_CONDITIONS,
  normalizeCondition,
  serializeConditions,
  type DataTableFilterField,
  type FilterCondition,
} from './filter-model.js';

/** `DataTable`'s advanced filter: the fields it offers and the applied conditions, usually from the URL. */
export interface DataTableConditions {
  readonly fields: readonly DataTableFilterField[];
  /** The applied conditions, such as `useTableFilterUrlState().conditions`. */
  readonly value: readonly FilterCondition[];
  /** Receives the complete conditions whenever they change; unfinished rows are never passed. */
  readonly onChange: (conditions: FilterCondition[]) => void;
  /** The field picker's group for fields without a `group`, such as "Document". */
  readonly mainGroup?: string;
}

let lastRowId = 0;
export const newRowId = () => `condition-${++lastRowId}`;

const rowsOf = (conditions: readonly FilterCondition[]): ConditionRowState[] =>
  conditions.map((condition) => ({ id: newRowId(), ...condition }));

/** The rows that can be sent, in order, each with only what its operator uses. */
export function completeConditions(
  rows: readonly ConditionRowState[],
  fields: readonly DataTableFilterField[],
): FilterCondition[] {
  return rows.flatMap((row) => {
    const field = fields.find((entry) => entry.name === row.field);
    return isComplete(row, field)
      ? [
          normalizeCondition(
            {
              field: row.field,
              op: row.op,
              value: row.value,
              descendants: row.descendants,
            },
            field!,
          ),
        ]
      : [];
  });
}

const NONE: readonly FilterCondition[] = [];

/**
 * The rows of the advanced filter, shared by the popover and the quick filters so the two always agree
 * (table.md, "Lọc nâng cao", item 2). A change that completes, alters or removes a condition applies at once; a row
 * still missing its value stays here, unsent. When the applied conditions change elsewhere (Back, "Clear search and
 * filters"), the rows follow them and unfinished rows are dropped.
 */
export function useConditionController(conditions?: DataTableConditions) {
  const fields = conditions?.fields ?? [];
  const applied = conditions?.value ?? NONE;
  const appliedKey = serializeConditions(applied) ?? '';
  const [state, setState] = useState(() => ({
    rows: rowsOf(applied),
    seen: appliedKey,
    written: appliedKey,
  }));
  const [open, setOpen] = useState(false);
  let current = state;
  if (appliedKey !== state.seen) {
    // The applied conditions changed: by this controller's own write (its rows stay), or elsewhere.
    current =
      appliedKey === state.written
        ? { ...state, seen: appliedKey }
        : { rows: rowsOf(applied), seen: appliedKey, written: appliedKey };
    setState(current);
  }
  // The latest rows for handlers that run before the next render, such as two changes in one event.
  const rowsRef = useRef(current.rows);
  const onChangeRef = useRef(conditions?.onChange);
  const appliedRef = useRef(appliedKey);
  const fieldsRef = useRef(fields);
  useLayoutEffect(() => {
    rowsRef.current = current.rows;
    onChangeRef.current = conditions?.onChange;
    appliedRef.current = appliedKey;
    fieldsRef.current = fields;
  });

  const commit = useCallback((rows: ConditionRowState[]) => {
    rowsRef.current = rows;
    const complete = completeConditions(rows, fieldsRef.current);
    const key = serializeConditions(complete) ?? '';
    setState((old) => ({ ...old, rows, written: key }));
    if (key !== appliedRef.current) onChangeRef.current?.(complete);
  }, []);
  const update = useCallback(
    (id: string, patch: Partial<ConditionRowState>) =>
      commit(
        rowsRef.current.map((row) =>
          row.id === id ? { ...row, ...patch } : row,
        ),
      ),
    [commit],
  );
  const add = useCallback(() => {
    if (rowsRef.current.length >= MAX_CONDITIONS) return;
    commit([...rowsRef.current, { id: newRowId() }]);
  }, [commit]);
  const remove = useCallback(
    (id: string) => commit(rowsRef.current.filter((row) => row.id !== id)),
    [commit],
  );
  const clear = useCallback(() => commit([]), [commit]);
  /** A quick filter's change: its field's first row takes the condition, or goes when the quick filter is cleared. */
  const setQuick = useCallback(
    (name: string, condition: Omit<FilterCondition, 'field'> | undefined) => {
      const rows = rowsRef.current;
      const index = rows.findIndex((row) => row.field === name);
      if (!condition) {
        if (index >= 0) commit(rows.filter((_, at) => at !== index));
        return;
      }
      const next = {
        field: name,
        op: condition.op,
        value: condition.value,
        descendants: condition.descendants,
      };
      commit(
        index >= 0
          ? rows.map((row, at) =>
              at === index ? { id: row.id, ...next } : row,
            )
          : [...rows, { id: newRowId(), ...next }],
      );
    },
    [commit],
  );
  return {
    enabled: conditions !== undefined,
    fields,
    mainGroup: conditions?.mainGroup,
    rows: current.rows,
    count: applied.length,
    open,
    setOpen,
    add,
    update,
    remove,
    clear,
    replace: commit,
    setQuick,
  };
}

export type ConditionController = ReturnType<typeof useConditionController>;
