import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import type { ConditionRowState } from './condition-hooks.js';
import {
  isComplete,
  MAX_CONDITIONS,
  normalizeCondition,
  operatorsOf,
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
  /** One-click conditions listed first in "Lọc", such as "Quá hạn trên 30 ngày": 0 to 3 of them, each adds all it names. */
  readonly suggestions?: readonly {
    readonly key: string;
    readonly label: string;
    readonly conditions: readonly FilterCondition[];
  }[];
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

/** A new row for a picked field: its default operator, and "include sub-units" on for a unit field. */
export function rowForField(field: DataTableFilterField): ConditionRowState {
  return {
    id: newRowId(),
    field: field.name,
    op: operatorsOf(field)[0],
    descendants: field.hierarchy ? true : undefined,
  };
}

/**
 * The conditions of the advanced filter's chips (table.md, "Lọc nâng cao"). A change that completes, alters or removes a
 * condition applies at once; a condition still missing its value stays here, unsent, while its editor is open, and
 * `prune` drops it when the editor closes. When the applied conditions change elsewhere (Back, "Clear search and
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
  // "Filter"'s list of fields is open.
  const [open, setOpen] = useState(false);
  // The condition whose chip has its editor open: a new one stays here, unsent and with its chip, until it has a value.
  const [editingId, setEditingId] = useState<string>();
  const editingRef = useRef<string | undefined>(undefined);
  const setEditing = useCallback((id: string | undefined) => {
    editingRef.current = id;
    setEditingId(id);
  }, []);
  // How the last press in a filter popover came, so an editor opened by a pick knows whether a finger started it.
  const pointerRef = useRef('');
  const notePointer = useCallback((type: string) => {
    pointerRef.current = type;
  }, []);
  const lastPointer = useCallback(() => pointerRef.current, []);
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
  /** "Add condition" with its field already picked; returns the new row's id, to move the focus to its value. */
  const addField = useCallback(
    (name: string): string | undefined => {
      const field = fieldsRef.current.find((entry) => entry.name === name);
      if (!field || rowsRef.current.length >= MAX_CONDITIONS) return undefined;
      const row = rowForField(field);
      commit([...rowsRef.current, row]);
      return row.id;
    },
    [commit],
  );
  /** A suggestion's conditions, added whole, after the ones already there. */
  const addConditions = useCallback(
    (added: readonly FilterCondition[]) =>
      commit(
        [
          ...rowsRef.current,
          ...added.map((condition) => ({ id: newRowId(), ...condition })),
        ].slice(0, MAX_CONDITIONS),
      ),
    [commit],
  );
  const remove = useCallback(
    (id: string) => commit(rowsRef.current.filter((row) => row.id !== id)),
    [commit],
  );
  const clear = useCallback(() => commit([]), [commit]);
  /**
   * Drops the conditions still missing a value, when their editor closes: an unfinished condition is never kept. The one
   * whose editor is open stays.
   */
  const prune = useCallback(() => {
    const kept = rowsRef.current.filter(
      (row) =>
        row.id === editingRef.current ||
        isComplete(
          row,
          fieldsRef.current.find((entry) => entry.name === row.field),
        ),
    );
    if (kept.length !== rowsRef.current.length) commit(kept);
  }, [commit]);
  return {
    enabled: conditions !== undefined,
    fields,
    mainGroup: conditions?.mainGroup,
    suggestions: conditions?.suggestions,
    rows: current.rows,
    count: applied.length,
    open,
    setOpen,
    editing: editingId,
    setEditing,
    notePointer,
    lastPointer,
    addField,
    addConditions,
    update,
    remove,
    clear,
    prune,
    replace: commit,
  };
}

export type ConditionController = ReturnType<typeof useConditionController>;
