import { useTranslation } from '@nocobase/i18n/client';
import {
  Fragment,
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
} from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router';

import { toneVariables } from '#components/tone';
import type { ModuleFlyoutController } from '#hooks/use-module-flyout';
import { packColumns, splitGroup } from '#lib/module-flyout-model';
import { routeTone } from '#lib/module-tone';
import { SETTINGS_HOME } from '#lib/navigation-transform';
import { linkState } from '#lib/subsystem';

import {
  routeKey,
  type RouteNavigationItem,
} from '../routing/route-navigation.js';

/**
 * Application change (docs/design/dieu-huong-phan-he.md, "Bảng con"): the panel a rail cell opens beside the rail,
 * listing every page of its subsystem in columns, one click from anywhere. `useModuleFlyout` says when it is open.
 * Nothing animates (.agents/rules/shell.md, "No sidebar motion").
 *
 * The same panel opens beside a group's row in the module sidebar, listing that group alone (`single`; owner,
 * 2026-12-11).
 *
 * It is drawn hidden while the pointer waits on the cell and then only made visible (.agents/rules/performance.md), and
 * it is a plain fixed box rather than a popover: its place is known from its cell, and a popover's mount alone cost a
 * slow machine more than the whole budget.
 */

/** A column's width in px, and what the rail and the margins take. */
const COLUMN_WIDTH = 220;
const BESIDE = 88;
/** What the rail and the module sidebar take, and the most columns one group's panel has. */
const BESIDE_COLUMN = 300;
const GROUP_COLUMNS = 3;
/** From the cell to the panel, and from the panel to the window's edge. */
const GAP = 12;
const MARGIN = 8;

/** The panel of one rail cell or group row, shown or waiting to be. */
export function ModuleFlyout({
  flyout,
  anchor,
  shown,
  item,
  groups,
  selectedKey,
  single = false,
}: {
  readonly flyout: ModuleFlyoutController;
  /** The rail cell or group row it sits beside. */
  readonly anchor: HTMLElement;
  readonly shown: boolean;
  /** The rail entry or group: its name, icon, tone and home page. */
  readonly item: RouteNavigationItem;
  /** `item` is one group and `groups` its rows. */
  readonly single?: boolean;
  /** Its groups and loose pages, as the module sidebar lists them. */
  readonly groups: readonly RouteNavigationItem[];
  readonly selectedKey: string | undefined;
}): ReactElement {
  const { t } = useTranslation(item.route.packageName);
  const { panelRef, close, hold, release } = flyout;
  const ref = useRef<HTMLElement | null>(null);
  const focus = shown && flyout.open?.focus;

  // Top-aligned with its cell and pushed up to fit, never above it: the pointer's way in stays short.
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel) return;
    const cell = anchor.getBoundingClientRect();
    panel.style.left = `${cell.right + GAP}px`;
    panel.style.top = `${Math.max(MARGIN, Math.min(cell.top, window.innerHeight - MARGIN - panel.offsetHeight))}px`;
  }, [anchor, groups]);
  useLayoutEffect(() => {
    if (!shown) return;
    panelRef.current = ref.current;
    return () => {
      panelRef.current = null;
    };
  }, [shown, panelRef]);
  useEffect(() => {
    if (!focus) return;
    const frame = requestAnimationFrame(() =>
      ref.current
        ?.querySelector<HTMLElement>('[data-flyout-column] a')
        ?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [focus]);

  const title = item.route.navigation?.title ?? '';
  function onKeyDown(event: ReactKeyboardEvent<HTMLElement>): void {
    const panel = event.currentTarget;
    const active = document.activeElement as HTMLElement;
    const links = Array.from(panel.querySelectorAll<HTMLElement>('a'));
    if (event.key === 'Tab') {
      if (active !== links.at(event.shiftKey ? 0 : -1)) return;
      event.preventDefault();
      close();
      anchor.focus();
      return;
    }
    if (!event.key.startsWith('Arrow')) return;
    event.preventDefault();
    const lists = Array.from(
      panel.querySelectorAll('[data-flyout-column]'),
      (column) => Array.from(column.querySelectorAll<HTMLElement>('a')),
    );
    // The header's home link sits above the first column.
    const home = panel.querySelector<HTMLElement>('[data-flyout-home]');
    if (home) lists[0]?.unshift(home);
    const column = lists.findIndex((list) => list.includes(active));
    const row = lists[column]?.indexOf(active) ?? 0;
    if (event.key === 'ArrowDown') lists[column]?.[row + 1]?.focus();
    else if (event.key === 'ArrowUp') lists[column]?.[row - 1]?.focus();
    else if (event.key === 'ArrowLeft' && column <= 0) {
      close();
      anchor.focus();
    } else {
      const next = lists[column + (event.key === 'ArrowRight' ? 1 : -1)];
      next?.[Math.min(row, next.length - 1)]?.focus();
    }
  }

  return createPortal(
    <nav
      ref={ref}
      aria-label={t(title, { defaultValue: title })}
      data-slot={shown ? 'module-flyout' : 'module-flyout-prepared'}
      className='fixed z-50 max-h-[calc(100dvh-1rem)] max-w-[calc(100vw-4.5rem)] overflow-auto rounded-lg border bg-popover text-popover-foreground shadow-md'
      style={shown ? undefined : { visibility: 'hidden' }}
      inert={!shown}
      onKeyDown={onKeyDown}
      onPointerEnter={hold}
      onPointerLeave={(event) => {
        if (event.pointerType !== 'touch') release();
      }}
      // Choosing a row closes the panel, the page already open included.
      onClick={(event) => {
        if ((event.target as Element).closest('a')) close();
      }}
    >
      <FlyoutContent
        item={item}
        groups={groups}
        selectedKey={selectedKey}
        single={single}
      />
    </nav>,
    document.body,
  );
}

/** Everything in the panel. Memoized: showing a prepared panel redraws none of it. */
const FlyoutContent = memo(function FlyoutContent({
  item,
  groups,
  selectedKey,
  single,
}: {
  readonly item: RouteNavigationItem;
  readonly groups: readonly RouteNavigationItem[];
  readonly selectedKey: string | undefined;
  readonly single: boolean;
}): ReactElement {
  const { t } = useTranslation();
  // One translator for every row, each in its own route's namespace.
  const titleOf = ({ route }: RouteNavigationItem): string => {
    const title = route.navigation?.title ?? '';
    return t(title, { ns: route.packageName, defaultValue: title });
  };
  const Icon = item.route.navigation?.icon;
  const fit = (beside: number, most: number): number =>
    Math.min(
      most,
      Math.max(1, Math.floor((window.innerWidth - beside) / COLUMN_WIDTH)),
    );
  const columns = single
    ? splitGroup(groups, fit(BESIDE_COLUMN, GROUP_COLUMNS))
    : packColumns(groups, fit(BESIDE, 4));
  return (
    <>
      <div className='flex min-w-55 items-center gap-2 border-b px-3 py-2'>
        {Icon ? (
          <span
            style={toneVariables(routeTone(item.route))}
            className='grid size-7 shrink-0 place-items-center rounded-md bg-(--tone-current-surface) text-(--tone-current-foreground) [&>svg]:size-4'
          >
            <Icon aria-hidden />
          </span>
        ) : null}
        <span className='min-w-0 flex-1 truncate text-sm font-semibold'>
          {titleOf(item)}
        </span>
        {item.route.componentLoader ? (
          <Link
            data-flyout-home
            to={item.route.path}
            state={linkState(item)}
            className='flex h-8 shrink-0 items-center rounded-md px-2 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11'
          >
            {item.route.name === SETTINGS_HOME
              ? // System settings' own page, where a setting is searched for.
                t('settingsHome.openFromPanel')
              : t('moduleMap.openOverview', { module: titleOf(item) })}
          </Link>
        ) : null}
      </div>
      <div className='flex items-start gap-1 p-2'>
        {columns.map((blocks) => (
          <div
            key={routeKey(blocks[0].items[0].route)}
            data-flyout-column
            className='flex w-51 shrink-0 flex-col gap-3'
          >
            {blocks.map((block) => (
              // The second half of a long group has no heading of its own.
              <div key={routeKey(block.items[0].route)}>
                {block.group ? (
                  <p className='px-2 pb-1 text-xs font-semibold text-muted-foreground'>
                    {titleOf(block.group)}
                  </p>
                ) : block.caption ? (
                  <p className='px-2 pb-1 text-xs font-semibold text-muted-foreground'>
                    {t(block.caption)}
                  </p>
                ) : !single && item.subsystem && block === columns[0][0] ? (
                  // The daily pages, which the column lists above its groups.
                  <p className='px-2 pb-1 text-xs font-semibold text-muted-foreground'>
                    {t('moduleMap.daily')}
                  </p>
                ) : null}
                <ul>
                  {block.items.map((row) => (
                    <Fragment key={routeKey(row.route)}>
                      {row.startGroup && row !== block.items[0] ? (
                        <li
                          role='separator'
                          className='mx-2 my-1 border-t border-border'
                        />
                      ) : null}
                      {row.heading &&
                      !(block.caption && row === block.items[0]) ? (
                        <li className='px-2 pt-2 pb-0.5 text-xs leading-4 text-muted-foreground'>
                          {t(row.heading)}
                        </li>
                      ) : null}
                      <li>
                        <Link
                          to={row.route.path}
                          state={linkState(row)}
                          aria-current={
                            routeKey(row.route) === selectedKey
                              ? 'page'
                              : undefined
                          }
                          className='flex min-h-8 items-center rounded-md px-2 py-1 text-sm leading-5 outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-accent aria-[current=page]:font-semibold pointer-coarse:min-h-11'
                        >
                          {titleOf(row)}
                        </Link>
                      </li>
                    </Fragment>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
});
