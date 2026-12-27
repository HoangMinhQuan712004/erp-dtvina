import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { useEffect } from 'react';

import { whenQuiet } from '#lib/when-quiet';

import { loadRouteModule } from './route-modules.js';
import { matchRouteTree } from './route-navigation.js';

/** How many screens a person's browser downloads ahead. */
const KEPT = 5;
const LIMIT = 40;

type Counts = Record<string, number>;

const keyOf = (userId: string) => `erp.screens.${userId}`;

function read(userId: string): Counts {
  try {
    const value: unknown = JSON.parse(
      window.localStorage.getItem(keyOf(userId)) ?? '{}',
    );
    return value !== null && typeof value === 'object' ? (value as Counts) : {};
  } catch {
    return {};
  }
}

/** A screen reached from a menu: no record in its address, at most two steps deep. */
export function isScreen(pathname: string): boolean {
  const steps = pathname.split('/').filter(Boolean);
  return (
    steps.length >= 1 &&
    steps.length <= 2 &&
    steps.every((step) => step !== 'new' && !/\d|[0-9a-f]{8}-/u.test(step))
  );
}

/** The counts after one more visit; the least visited give way. */
export function visited(counts: Counts, pathname: string): Counts {
  const next = { ...counts, [pathname]: (counts[pathname] ?? 0) + 1 };
  return Object.fromEntries(
    Object.entries(next)
      .toSorted(([, a], [, b]) => b - a)
      .slice(0, LIMIT),
  );
}

export function mostVisited(counts: Counts): readonly string[] {
  return Object.entries(counts)
    .toSorted(([, a], [, b]) => b - a)
    .slice(0, KEPT)
    .map(([pathname]) => pathname);
}

/**
 * Application change (.agents/rules/performance.md): the screens this person opens most are downloaded once the software
 * has nothing else to fetch, so their first opening waits for the data only. Kept per person in this browser. Code only:
 * it reads no data and decides nothing about access.
 */
export function useFrequentScreens(
  routes: readonly AppClientRegisteredRoute[],
  pathname: string,
  userId: string | undefined,
): void {
  useEffect(() => {
    if (!userId || !isScreen(pathname)) return;
    try {
      window.localStorage.setItem(
        keyOf(userId),
        JSON.stringify(visited(read(userId), pathname)),
      );
    } catch {
      // A full or closed storage only loses the head start.
    }
  }, [userId, pathname]);

  useEffect(() => {
    if (!userId) return;
    return whenQuiet(() => {
      for (const screen of mostVisited(read(userId)))
        for (const { route } of matchRouteTree(routes, screen) ?? [])
          if (route.componentLoader)
            void loadRouteModule(route.componentLoader);
    });
  }, [routes, userId]);
}
