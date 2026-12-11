import { createContext, useState } from 'react';

import type { RouteNavigationItem } from '../routing/route-navigation.js';
import {
  ALL_REPORTS_ROUTE,
  MODULE_MAP,
  MODULE_OF_ROUTE,
  offersPage,
  pageOfTrail,
  type ModuleKey,
} from './module-map.js';

/**
 * Application change (docs/design/quy-hoach-erp.md, L4): the subsystem on screen is where the page was opened from. A
 * menu link says its subsystem in the history state, never in the URL. A page reached any other way (Ctrl+K, a notice, a
 * link inside a record, a reload) shows in its owner.
 */

/**
 * Where a page is shown: a subsystem, or System settings, which shares one page with Kế toán (the company, owner
 * 2026-12-11).
 */
export type PlaceKey = ModuleKey | 'settings';

/** Whether System settings may show a matched trail: the company, and the tabs reached from it. */
const settingsOffers = (names: readonly string[]): boolean =>
  names.includes('accountingSettings');

/** Told apart after a reload, which keeps the history state: a reload shows the owner. */
const BOOT = Math.random().toString(36).slice(2);

/** The history state of a link: the place it opens from, or `null` for "the owner". */
export function openState(subsystem: PlaceKey | null): {
  readonly opened: { readonly from: PlaceKey | null; readonly boot: string };
} {
  return { opened: { from: subsystem, boot: BOOT } };
}

/** The history state of a menu row's link. */
export function linkState(
  item: Pick<RouteNavigationItem, 'subsystem' | 'settings'>,
): ReturnType<typeof openState> | undefined {
  const from = item.subsystem ?? (item.settings ? 'settings' : undefined);
  return from ? openState(from) : undefined;
}

function stated(state: unknown): PlaceKey | null | undefined {
  const opened = (state as ReturnType<typeof openState> | null | undefined)
    ?.opened;
  return opened?.boot === BOOT ? opened.from : undefined;
}

export interface Place {
  readonly key: string;
  readonly page: string | undefined;
  readonly subsystem: PlaceKey | undefined;
}

export interface SubsystemInput {
  /** The route names of the matched trail, root first. */
  readonly names: readonly string[];
  readonly location: {
    readonly key: string;
    readonly search: string;
    readonly state?: unknown;
  };
}

/** The subsystem of a location, given the one shown before it and those of the history entries already seen. */
export function resolveSubsystem(
  { names, location }: SubsystemInput,
  previous: Place | undefined,
  seen: ReadonlyMap<string, PlaceKey | undefined>,
): Place {
  const page = pageOfTrail(names);
  const place = (subsystem: PlaceKey | undefined): Place => ({
    key: location.key,
    page,
    subsystem,
  });
  if (page === undefined) return place(undefined);
  const owner = MODULE_OF_ROUTE.get(page)?.key;
  const valid = (key: string | null | undefined): key is PlaceKey =>
    key === 'settings'
      ? settingsOffers(names)
      : MODULE_MAP.some((module) => module.key === key) &&
        offersPage(key as ModuleKey, page);
  // "Tất cả báo cáo" says its subsystem in its own address.
  if (page === ALL_REPORTS_ROUTE) {
    const asked = new URLSearchParams(location.search).get('module');
    return place(valid(asked) ? asked : owner);
  }
  const from = stated(location.state);
  if (from !== undefined) return place(valid(from) ? from : owner);
  const before = seen.get(location.key);
  if (valid(before)) return place(before);
  // A filter, a tab or a record's drawer on the same page, or a link on a subsystem's own home, stays where it was.
  if (
    previous &&
    valid(previous.subsystem) &&
    (previous.page === page ||
      previous.subsystem === 'settings' ||
      MODULE_MAP.some((module) => module.home === previous.page))
  )
    return place(previous.subsystem);
  return place(owner);
}

export function useActiveSubsystem(
  names: readonly string[],
  location: SubsystemInput['location'],
): PlaceKey | undefined {
  const page = pageOfTrail(names);
  const [memory, setMemory] = useState(() => {
    const place = resolveSubsystem({ names, location }, undefined, new Map());
    return { place, seen: new Map([[place.key, place.subsystem]]) };
  });
  const { place } = memory;
  if (place.key === location.key && place.page === page) return place.subsystem;
  // State adjusted while rendering, as React recommends over an effect.
  const next = resolveSubsystem({ names, location }, place, memory.seen);
  setMemory({
    place: next,
    seen: new Map(memory.seen).set(next.key, next.subsystem),
  });
  return next.subsystem;
}

/** The place on screen, set by the App layout; outside it, a page's owner. */
export const ActiveSubsystemContext = createContext<PlaceKey | undefined>(
  undefined,
);

const leaves = (item: RouteNavigationItem): RouteNavigationItem[] =>
  item.children.length ? item.children.flatMap(leaves) : [item];

/**
 * The row of a subsystem's column that is the page on screen: of the rows that open the page, the narrowed one the
 * address matches, else the plain one.
 */
export function selectedRow(
  column: RouteNavigationItem,
  page: string,
  search: string,
): RouteNavigationItem | undefined {
  if (column.route.name === page) return column;
  const params = new URLSearchParams(search);
  const rows = column.children
    .flatMap(leaves)
    .filter((row) => row.pages?.includes(page));
  return (
    rows
      .filter(
        (row) =>
          row.match &&
          Object.entries(row.match).every(
            ([name, value]) => params.get(name) === value,
          ),
      )
      .sort(
        (a, b) => Object.keys(b.match!).length - Object.keys(a.match!).length,
      )[0] ?? rows.find((row) => !row.match)
  );
}
