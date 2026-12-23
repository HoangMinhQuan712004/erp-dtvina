import { useCallback, useState } from 'react';

/**
 * The pending changes of a screen edited cell by cell (Tổ chức, Người dùng, Vai trò): keyed by `row:field`, held
 * until one Lưu. A value set back to what is saved is no change. Values are compared as JSON, so a list is given in a
 * stable order.
 */
export interface CellEdits {
  readonly count: number;
  readonly entries: readonly (readonly [key: string, value: unknown])[];
  value<T>(key: string, saved: T): T;
  changed(key: string): boolean;
  set<T>(key: string, value: T, saved: T): void;
  reset(): void;
}

export function useCellEdits(): CellEdits {
  const [held, setHeld] = useState<ReadonlyMap<string, unknown>>(new Map());
  const set = useCallback(<T>(key: string, value: T, saved: T) => {
    setHeld((old) => {
      const next = new Map(old);
      if (JSON.stringify(value) === JSON.stringify(saved)) next.delete(key);
      else next.set(key, value);
      return next;
    });
  }, []);
  const reset = useCallback(() => setHeld(new Map()), []);
  return {
    count: held.size,
    entries: [...held.entries()],
    value: <T>(key: string, saved: T): T =>
      held.has(key) ? (held.get(key) as T) : saved,
    changed: (key) => held.has(key),
    set,
    reset,
  };
}
