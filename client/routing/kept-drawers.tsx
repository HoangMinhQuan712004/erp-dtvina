/**
 * Application change (.agents/rules/performance.md): the drawers of the last records read are kept, hidden, under
 * their list. Opening one of them again only shows it: nothing is built a second time, and its figures are read again
 * behind it (an `<Activity>` that shows again runs its effects again).
 *
 * Only a page that says so is kept (`useKeepDrawer`): never a form being typed in. A kept drawer is dropped after
 * any write of this person (save, approve, cancel, delete), and each one is its own instance, so no state passes
 * between two records.
 */
import {
  Activity,
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ContextType,
  type PropsWithChildren,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  UNSAFE_LocationContext as LocationContext,
  UNSAFE_RouteContext as RouteContext,
  useLocation,
  useResolvedPath,
} from 'react-router';

import { dataChangeEpoch } from '#hooks/use-data-changes';
import { writesSoFar } from '#lib/read-ahead';

/* eslint-disable react-refresh/only-export-components -- the provider and its hook are one thing */

/** How many closed drawers stay under one list. */
const KEPT = 3;

const stamp = (): string => `${writesSoFar()}:${dataChangeEpoch()}`;

interface Slot {
  /** The instance; it stays when ‹ › moves the open drawer to the next record, as it did before. */
  readonly id: number;
  readonly record: string;
  /** What had been written when the record was opened. */
  readonly stamp: string;
  /** Shown before: it only appears, its entrance is not played again. */
  readonly again?: boolean;
}

interface Held {
  outlet: ReactNode;
  location: ContextType<typeof LocationContext>;
  keep: boolean;
}

const KeepContext = createContext<((keep: boolean) => void) | null>(null);

const AgainContext = createContext(false);

/** The drawer this renders in was kept and is only shown again. */
export function useShownAgain(): boolean {
  return useContext(AgainContext);
}

/** Says whether the drawer this renders in may be kept when it closes. */
export function useKeepDrawer(keep: boolean, record: string): void {
  const say = useContext(KeepContext);
  useLayoutEffect(() => say?.(keep), [say, keep, record]);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/u;

export function KeptDrawers({ children }: PropsWithChildren): ReactElement {
  const route = useContext(RouteContext);
  const location = useContext(LocationContext);
  const { pathname } = useLocation();
  const own = useResolvedPath('.').pathname.replace(/\/+$/u, '');
  const outlet = route.outlet;
  const first = pathname.slice(own.length + 1).split('/')[0] ?? '';
  const record = outlet && UUID.test(first) ? first : null;
  // The screen under a record or a new form stands still: it keeps the address it had when it was last on top, so
  // opening, ‹ › and closing do not draw it again (.agents/rules/performance.md). What is opened reads the live one.
  // A child that is a tab or a sub-page of this page is not covering it and keeps following the address.
  const covering = Boolean(outlet) && (first === 'new' || UUID.test(first));
  // oxlint-disable-next-line react/hook-use-state
  const [under] = useState(() => new Map([['at', location]]));
  // Closing by going back gives the same entry in a new object: the page keeps the one it has and draws nothing.
  if (!covering && under.get('at')?.location.key !== location.location.key)
    under.set('at', location);

  // One store for the life of the list, never replaced.
  // oxlint-disable-next-line react/hook-use-state
  const [held] = useState(() => new Map<number, Held>());
  const [state, setState] = useState<{
    readonly record: string | null;
    readonly active: number | null;
    readonly slots: readonly Slot[];
    readonly next: number;
  }>({ record: null, active: null, slots: [], next: 1 });

  if (state.record !== record) {
    let { slots, next } = state;
    let active: number | null = null;
    const open = slots.find((slot) => slot.id === state.active);
    if (record && open) {
      // ‹ ›: the open drawer moves on; a kept copy of the record it moves to would be a second one.
      active = open.id;
      slots = slots
        .filter((slot) => slot.id === open.id || slot.record !== record)
        .map((slot) =>
          slot.id === open.id ? { id: slot.id, record, stamp: stamp() } : slot,
        );
    } else {
      const now = stamp();
      // The one just closed goes unless its page said it may stay; the newest stands last.
      if (open) {
        const others = slots.filter((slot) => slot !== open);
        slots =
          held.get(open.id)?.keep && open.stamp === now
            ? [...others, open]
            : others;
      }
      slots = slots.filter((slot) => slot.stamp === now);
      if (record) {
        const found = slots.find((slot) => slot.record === record);
        if (found) {
          active = found.id;
          slots = slots.map((slot) =>
            slot === found ? { ...slot, again: true } : slot,
          );
        } else {
          active = next;
          slots = [...slots, { id: next, record, stamp: now }];
          next += 1;
        }
      }
      // The oldest closed ones go first.
      const closed = slots.filter((slot) => slot.id !== active);
      const gone = new Set(closed.slice(0, Math.max(0, closed.length - KEPT)));
      slots = slots.filter((slot) => !gone.has(slot));
    }
    for (const id of held.keys())
      if (!slots.some((slot) => slot.id === id)) held.delete(id);
    setState({ record, active, slots, next });
  }

  // What the open drawer shows now is what stays when it closes.
  if (state.active !== null && record && state.record === record) {
    held.set(state.active, {
      outlet,
      location,
      keep: held.get(state.active)?.keep ?? false,
    });
  }

  const open = outlet ? (
    <LocationContext.Provider value={location}>
      {outlet}
    </LocationContext.Provider>
  ) : (
    outlet
  );
  const shown = state.slots.length ? (
    <>
      {state.slots.map((slot) => (
        <KeptSlot
          key={slot.id}
          held={held}
          id={slot.id}
          visible={slot.id === state.active}
          again={slot.again ?? false}
        />
      ))}
      {state.active === null ? open : null}
    </>
  ) : (
    open
  );
  // A list that never kept a drawer is given exactly what it was given before.
  const value = useMemo(
    () => ({ ...route, outlet: shown }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shown` is made of these
    [route, state, location],
  );
  return (
    <RouteContext.Provider value={value}>
      <LocationContext.Provider value={under.get('at') ?? location}>
        {children}
      </LocationContext.Provider>
    </RouteContext.Provider>
  );
}

function KeptSlot({
  held,
  id,
  visible,
  again,
}: {
  readonly held: Map<number, Held>;
  readonly id: number;
  readonly visible: boolean;
  readonly again: boolean;
}): ReactElement | null {
  // oxlint-disable-next-line react/hook-use-state
  const [say] = useState(() => (keep: boolean) => {
    const own = held.get(id);
    if (own) own.keep = keep;
  });
  const own = held.get(id);
  if (!own) return null;
  return (
    <Activity mode={visible ? 'visible' : 'hidden'}>
      <KeepContext.Provider value={say}>
        <AgainContext.Provider value={again}>
          <LocationContext.Provider value={own.location}>
            {own.outlet}
          </LocationContext.Provider>
        </AgainContext.Provider>
      </KeepContext.Provider>
    </Activity>
  );
}
