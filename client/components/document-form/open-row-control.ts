import { useMemo } from 'react';

/**
 * Which line's panel is open, kept outside the host form. A form that held it as `useState` was drawn again, with its head, its
 * totals and every section, each time a line was chosen or the panel moved on (20 lines, CPU x4: about 290 ms a click); with
 * this the form is not drawn at all and only `DocLines` hears of it. The form keeps the control and, where an error strip must
 * show a line, calls `set(id)`. Made by `useOpenRowControl`.
 */
export interface OpenRowControl {
  readonly get: () => string | null;
  readonly set: (id: string | null) => void;
  readonly subscribe: (listener: () => void) => () => void;
}

/** A stable `OpenRowControl`: it never makes its host draw again. */
export function useOpenRowControl(): OpenRowControl {
  return useMemo(() => {
    const held: { id: string | null } = { id: null };
    const listeners = new Set<() => void>();
    return {
      get: () => held.id,
      set: (id) => {
        if (id === held.id) return;
        held.id = id;
        for (const listener of [...listeners]) listener();
      },
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
  }, []);
}
