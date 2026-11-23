import { useCallback, useEffect, useMemo, useReducer } from 'react';

/**
 * A value with Hoàn tác and Làm lại, step by step (docs/design/roles-page-ui.md, mục 6). A change that returns the
 * same value records no step.
 */
interface State<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
}

type Action<T> =
  | { readonly type: 'apply'; readonly change: (value: T) => T }
  | { readonly type: 'undo' }
  | { readonly type: 'redo' }
  | { readonly type: 'reset'; readonly value: T };

const LIMIT = 100;

function reducer<T>(state: State<T>, action: Action<T>): State<T> {
  switch (action.type) {
    case 'apply': {
      const next = action.change(state.present);
      if (next === state.present) return state;
      return {
        past: [...state.past.slice(-(LIMIT - 1)), state.present],
        present: next,
        future: [],
      };
    }
    case 'undo': {
      const previous = state.past.at(-1);
      if (previous === undefined) return state;
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
      };
    }
    case 'redo': {
      const [next, ...rest] = state.future;
      if (next === undefined) return state;
      return {
        past: [...state.past, state.present],
        present: next,
        future: rest,
      };
    }
    case 'reset':
      return { past: [], present: action.value, future: [] };
  }
}

export interface History<T> {
  readonly value: T;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly apply: (change: (value: T) => T) => void;
  readonly undo: () => void;
  readonly redo: () => void;
  readonly reset: (value: T) => void;
}

export function useHistory<T>(initial: () => T): History<T> {
  const [state, dispatch] = useReducer(
    reducer as (state: State<T>, action: Action<T>) => State<T>,
    undefined,
    () => ({ past: [], present: initial(), future: [] }),
  );
  const apply = useCallback(
    (change: (value: T) => T) => dispatch({ type: 'apply', change }),
    [],
  );
  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'redo' }), []);
  const reset = useCallback(
    (value: T) => dispatch({ type: 'reset', value }),
    [],
  );
  return useMemo(
    () => ({
      value: state.present,
      canUndo: state.past.length > 0,
      canRedo: state.future.length > 0,
      apply,
      undo,
      redo,
      reset,
    }),
    [state, apply, undo, redo, reset],
  );
}

const typing = (target: EventTarget | null) => {
  const element = target as HTMLElement | null;
  return Boolean(
    element &&
    (element.tagName === 'INPUT' ||
      element.tagName === 'TEXTAREA' ||
      element.tagName === 'SELECT' ||
      element.isContentEditable),
  );
};

/** Ctrl+Z (⌘Z) undoes and Ctrl+Shift+Z or Ctrl+Y redoes while `active`, except inside a text box. */
export function useUndoKeys(
  active: boolean,
  history: Pick<History<unknown>, 'undo' | 'redo'>,
): void {
  const { undo, redo } = history;
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || typing(event.target)) return;
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        undo();
      } else if ((key === 'z' && event.shiftKey) || key === 'y') {
        event.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, undo, redo]);
}
