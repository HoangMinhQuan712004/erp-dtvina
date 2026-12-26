import { useApiClient } from '@nocobase/app-client';
import type { AppClientRegisteredRoute } from '@nocobase/app-client/plugins';
import { useEffect } from 'react';
import { useHref } from 'react-router';

import { DOCUMENT_TYPE_ROUTES } from '#lib/document-links';
import { prefetchRecordPage } from '#lib/read-ahead';

import { loadRouteModule } from './route-modules.js';
import { matchRouteTree } from './route-navigation.js';

/** The type whose record page the route of this name shows. */
const TYPES: ReadonlyMap<string, string> = new Map(
  DOCUMENT_TYPE_ROUTES.flatMap((entry) =>
    (typeof entry.record === 'string'
      ? [entry.record]
      : (entry.record ?? [])
    ).map((name) => [name, entry.type] as const),
  ),
);

/** How long the pointer rests on a row before its record is read: a row only passed over asks for nothing. */
const DWELL_MS = 70;

/** The read of the record page shown at this address, if it shows one. */
function pageRead(
  routes: readonly AppClientRegisteredRoute[],
  pathname: string,
): string | undefined {
  const match = matchRouteTree(routes, pathname)?.at(-1);
  const type = match && TYPES.get(match.route.name ?? '');
  const id = match && (match.params as { id?: string } | undefined)?.id;
  // The item has a read of its own (`stock/items/:id/page`).
  return type && id && type !== 'item'
    ? `documents/${encodeURIComponent(type)}/records/${encodeURIComponent(id)}/page`
    : undefined;
}

/**
 * Application change (.agents/rules/performance.md, "Opening a record in one round"): a record is read the moment its
 * address is opened, beside the download of its screen, and the screens of the list on the page are downloaded while
 * the browser is idle, so pressing a row finds them there. It decides nothing about access: the server checks the read,
 * and a route is drawn only when allowed.
 */
export function useRecordWarmup(
  routes: readonly AppClientRegisteredRoute[],
  pathname: string,
  enabled: boolean,
): void {
  const api = useApiClient();
  useEffect(() => {
    const path = enabled ? pageRead(routes, pathname) : undefined;
    if (path) void prefetchRecordPage(api, path);
  }, [api, routes, pathname, enabled]);

  // A row the pointer rests on, or is pressed on, is read before the click lands. One read for a resting pointer at a
  // time, so running the mouse down a list asks the server for nothing.
  const base = useHref('/');
  useEffect(() => {
    if (!enabled) return;
    const root = base.replace(/\/$/u, '');
    let timer: number | undefined;
    let resting = false;
    const readOf = (target: EventTarget | null): string | undefined => {
      if (!(target instanceof Element)) return undefined;
      const link =
        target.closest<HTMLAnchorElement>('a[data-slot=record-link]') ??
        target
          .closest('tr, [data-slot=data-table-card]')
          ?.querySelector<HTMLAnchorElement>('a[data-slot=record-link]');
      if (!link) return undefined;
      const { pathname: to } = new URL(link.href, window.location.href);
      return to.startsWith(`${root}/`)
        ? pageRead(routes, to.slice(root.length))
        : undefined;
    };
    const over = (event: PointerEvent): void => {
      window.clearTimeout(timer);
      if (event.pointerType !== 'mouse' || resting) return;
      const path = readOf(event.target);
      if (!path) return;
      timer = window.setTimeout(() => {
        resting = true;
        void prefetchRecordPage(api, path).finally(() => {
          resting = false;
        });
      }, DWELL_MS);
    };
    const down = (event: PointerEvent): void => {
      window.clearTimeout(timer);
      const path = event.button === 0 ? readOf(event.target) : undefined;
      // A finger may be scrolling, not choosing: touch waits for the click.
      if (path && event.pointerType === 'mouse')
        void prefetchRecordPage(api, path);
    };
    document.addEventListener('pointerover', over, { passive: true });
    document.addEventListener('pointerdown', down, { passive: true });
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerover', over);
      document.removeEventListener('pointerdown', down);
    };
  }, [api, routes, base, enabled]);

  useEffect(() => {
    if (!enabled) return;
    const run = () => {
      const last = matchRouteTree(routes, pathname)?.at(-1)?.route;
      for (const child of last?.children ?? [])
        if (TYPES.has(child.name ?? '') && child.componentLoader)
          void loadRouteModule(child.componentLoader);
    };
    if (typeof window.requestIdleCallback === 'function') {
      const handle = window.requestIdleCallback(run, { timeout: 2000 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = window.setTimeout(run, 500);
    return () => window.clearTimeout(timer);
  }, [routes, pathname, enabled]);
}
