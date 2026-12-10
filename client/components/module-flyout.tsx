import { Popover } from '@base-ui/react/popover';
import { useTranslation } from '@nocobase/i18n/client';
import {
  useEffect,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactElement,
} from 'react';
import { Link } from 'react-router';

import { toneVariables } from '#components/tone';
import type { ModuleFlyoutController } from '#hooks/use-module-flyout';
import { packColumns } from '#lib/module-flyout-model';
import { routeTone } from '#lib/module-tone';

import {
  routeKey,
  type RouteNavigationItem,
} from '../routing/route-navigation.js';

/**
 * Application change (docs/design/dieu-huong-phan-he.md, "Bảng con"): the panel a rail cell opens beside the rail,
 * listing every page of its subsystem in columns, one click from anywhere. `useModuleFlyout` says when it is open.
 * Nothing animates (.agents/rules/shell.md, "No sidebar motion").
 */

/** A column's width in px, and what the rail and the margins take. */
const COLUMN_WIDTH = 220;
const BESIDE = 88;

/** The open panel of one rail cell. */
export function ModuleFlyout({
  flyout,
  item,
  groups,
  selectedKey,
}: {
  readonly flyout: ModuleFlyoutController;
  /** The rail entry: its name, icon, tone and home page. */
  readonly item: RouteNavigationItem;
  /** Its groups and loose pages, as the module sidebar lists them. */
  readonly groups: readonly RouteNavigationItem[];
  readonly selectedKey: string | undefined;
}): ReactElement | null {
  const { t } = useTranslation(item.route.packageName);
  const { t: tShell } = useTranslation();
  const { open, panelRef, close } = flyout;
  const focus = open?.focus;
  const key = open?.key;
  useEffect(() => {
    if (!focus) return;
    const frame = requestAnimationFrame(() =>
      panelRef.current
        ?.querySelector<HTMLElement>('[data-flyout-column] a')
        ?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [focus, key, panelRef]);
  if (!open) return null;

  const title = item.route.navigation?.title ?? '';
  const name = t(title, { defaultValue: title });
  const Icon = item.route.navigation?.icon;
  const columns = packColumns(
    groups,
    Math.min(
      4,
      Math.max(1, Math.floor((window.innerWidth - BESIDE) / COLUMN_WIDTH)),
    ),
  );

  function onKeyDown(event: ReactKeyboardEvent<HTMLElement>): void {
    const panel = event.currentTarget;
    const active = document.activeElement as HTMLElement;
    const links = Array.from(panel.querySelectorAll<HTMLElement>('a'));
    if (event.key === 'Tab') {
      if (active !== links.at(event.shiftKey ? 0 : -1)) return;
      event.preventDefault();
      close();
      open?.anchor.focus();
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
      open?.anchor.focus();
    } else {
      const next = lists[column + (event.key === 'ArrowRight' ? 1 : -1)];
      next?.[Math.min(row, next.length - 1)]?.focus();
    }
  }

  return (
    <Popover.Root open modal={false}>
      <Popover.Portal>
        <Popover.Positioner
          anchor={open.anchor}
          side='right'
          align='start'
          sideOffset={12}
          collisionPadding={8}
          // Top-aligned with its cell and pushed up to fit, never flipped above it: the pointer's way in stays short.
          collisionAvoidance={{
            side: 'none',
            align: 'shift',
            fallbackAxisSide: 'none',
          }}
          className='z-50'
        >
          <Popover.Popup
            role='presentation'
            initialFocus={false}
            finalFocus={false}
          >
            <nav
              ref={panelRef}
              aria-label={name}
              data-slot='module-flyout'
              className='max-h-[calc(100dvh-1rem)] max-w-[calc(100vw-4.5rem)] overflow-auto rounded-lg border bg-popover text-popover-foreground shadow-md'
              onKeyDown={onKeyDown}
              onPointerEnter={flyout.hold}
              onPointerLeave={(event) => {
                if (event.pointerType !== 'touch') flyout.release();
              }}
              // Choosing a row closes the panel, the page already open included.
              onClick={(event) => {
                if ((event.target as Element).closest('a')) close();
              }}
            >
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
                  {name}
                </span>
                {item.route.componentLoader ? (
                  <Link
                    data-flyout-home
                    to={item.route.path}
                    className='flex h-8 shrink-0 items-center rounded-md px-2 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11'
                  >
                    {tShell('moduleMap.home')}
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
                      <FlyoutBlock
                        key={routeKey(block.items[0].route)}
                        group={block.group}
                        items={block.items}
                        selectedKey={selectedKey}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </nav>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/** One group's heading and rows; the second half of a long group has no heading of its own. */
function FlyoutBlock({
  group,
  items,
  selectedKey,
}: {
  readonly group: RouteNavigationItem | undefined;
  readonly items: readonly RouteNavigationItem[];
  readonly selectedKey: string | undefined;
}): ReactElement {
  return (
    <div>
      {group ? (
        <p className='px-2 pb-1 text-xs font-semibold text-muted-foreground'>
          <RouteTitle item={group} />
        </p>
      ) : null}
      <ul>
        {items.map((item) => {
          const current = routeKey(item.route) === selectedKey;
          return (
            <li key={routeKey(item.route)}>
              <Link
                to={item.route.path}
                aria-current={current ? 'page' : undefined}
                className='flex min-h-8 items-center rounded-md px-2 py-1 text-sm leading-5 outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-accent aria-[current=page]:font-semibold pointer-coarse:min-h-11'
              >
                <RouteTitle item={item} />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RouteTitle({
  item,
}: {
  readonly item: RouteNavigationItem;
}): ReactElement {
  const { t } = useTranslation(item.route.packageName);
  const title = item.route.navigation?.title ?? '';
  return <>{t(title, { defaultValue: title })}</>;
}
