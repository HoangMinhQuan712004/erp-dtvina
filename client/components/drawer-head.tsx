import {
  createContext,
  useContext,
  useLayoutEffect,
  type ReactNode,
} from 'react';

/**
 * A bare drawer's own buttons, for the record head inside it to show in its first row (owner, 2026-11-24: on a phone
 * the slim bar above the head held only ×, 60px of nothing). `start` is the expand button, `null` where the drawer
 * cannot expand (a phone, `expandable={false}`); `end` is the close button.
 */
export interface DrawerHeadControls {
  readonly start: ReactNode;
  readonly end: ReactNode;
}

interface DrawerHeadValue extends DrawerHeadControls {
  /** Tells the drawer a head shows its buttons, so it stops drawing its own; the return value takes that back. */
  readonly claim: () => () => void;
}

/** Provided by `RouteOverlay` around a drawer's body: the controls in a bare drawer, `null` in any other overlay. */
export const DrawerHeadContext = createContext<DrawerHeadValue | null>(null);

/**
 * The enclosing bare drawer's expand and close buttons, which the caller must render in its first row: `start` before
 * its title, `end` last. `null` outside a bare drawer, where the head renders as on a page. While nothing has claimed
 * them (the record still loading, an error) the drawer draws them in its top corners over the body.
 */
export function useDrawerHeadControls(): DrawerHeadControls | null {
  const value = useContext(DrawerHeadContext);
  const claim = value?.claim;
  useLayoutEffect(() => claim?.(), [claim]);
  return value;
}
