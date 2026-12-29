import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { ChevronRight, FileText } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Link, useLocation } from 'react-router';

import { capCount } from '#extensions/nocobase-inbox/use-inbox-data';

import {
  useRouteAccess,
  useRouteTree,
} from '../../../routing/route-context.js';
import { buildRouteNavigation } from '../../../routing/route-navigation.js';
import { linksOf, openMenu, placeOf } from './menu.js';

/** The groups a person opened, on this device. */
const OPENED_KEY = 'dtv.menu.opened.v1';

function readOpened(): readonly string[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(OPENED_KEY) ?? '[]');
    return Array.isArray(kept)
      ? kept.filter((key): key is string => typeof key === 'string')
      : [];
  } catch {
    return [];
  }
}

/**
 * The groups of the menu. A first visit opens only that of the page on screen, as in the demo; what a person opens is open after
 * a reload too. The group of the page opens by itself on arriving there and may be folded again; it stays open for this visit,
 * so that no row moves under the pointer on going elsewhere, and is not kept as something the person opened.
 */
function useOpened(current: string | undefined) {
  const [kept, setKept] = useState<ReadonlySet<string>>(
    () => new Set(readOpened()),
  );
  const [opened, setOpened] = useState(kept);
  const [arrived, setArrived] = useState<string>();
  // Adjusted while rendering, as React recommends over an effect.
  if (current !== arrived) {
    setArrived(current);
    if (current && !opened.has(current))
      setOpened(new Set([...opened, current]));
  }
  useEffect(() => {
    try {
      localStorage.setItem(OPENED_KEY, JSON.stringify([...kept]));
    } catch {
      // Kept for this visit only.
    }
  }, [kept]);
  const toggle = (key: string): void => {
    const turned = (from: ReadonlySet<string>): ReadonlySet<string> => {
      const rest = [...from].filter((one) => one !== key);
      return new Set(opened.has(key) ? rest : [...rest, key]);
    };
    setKept(turned);
    setOpened(turned);
  };
  return { opened, toggle };
}

/** A row and the head of a group: 32px beside the page, 44px in a sheet and under a finger. */
const ROW =
  'flex w-full min-w-0 items-center gap-2.5 rounded-lg px-2.5 text-left text-13 outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring hover:bg-sidebar-accent';

/** The single column of DT Vina's menu: groups that fold, the pages of each under it. */
export function DtvMenu({
  label,
  badges = {},
  touch = false,
  onNavigate,
}: {
  readonly label: string;
  /** Counts beside a row, by its key. */
  readonly badges?: Readonly<Record<string, number>>;
  /** Drawn in a sheet: every row is a full finger target whatever the pointer. */
  readonly touch?: boolean;
  readonly onNavigate?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  const { pathname } = useLocation();
  const groups = useMemo(
    () =>
      loading
        ? []
        : openMenu(
            linksOf(buildRouteNavigation(routes, denied), routes, denied),
          ),
    [routes, denied, loading],
  );
  const place = placeOf(routes, pathname);
  const { opened, toggle } = useOpened(place?.group);
  const height = touch
    ? 'min-h-[44px]'
    : 'min-h-[32px] pointer-coarse:min-h-[44px]';
  return (
    <nav aria-label={label} aria-busy={loading} className='px-2.5 pb-4'>
      <ul className='grid gap-0.5'>
        {groups.map(({ group, rows }) => {
          const shown = opened.has(group.key);
          const here = place?.group === group.key;
          // What waits on the rows folded away.
          const waiting = shown
            ? 0
            : rows.reduce((sum, one) => sum + (badges[one.key] ?? 0), 0);
          const title = t(`dtvMenu.groups.${group.key}`);
          const list = `dtv-menu-${touch ? 'sheet-' : ''}${group.key}`;
          return (
            <li key={group.key}>
              <button
                type='button'
                aria-expanded={shown}
                aria-controls={list}
                aria-label={
                  waiting > 0
                    ? t('dtvMenu.waiting', {
                        name: title,
                        total: capCount(waiting),
                      })
                    : undefined
                }
                onClick={() => toggle(group.key)}
                className={cn(
                  ROW,
                  height,
                  'font-medium',
                  // Folded, the group still says the page on screen is one of its own.
                  here && !shown && 'bg-sidebar-accent font-semibold',
                )}
              >
                <group.icon
                  aria-hidden
                  className='size-4 shrink-0 text-muted-foreground'
                />
                <span className='min-w-0 flex-1 truncate'>{title}</span>
                <Count value={waiting} />
                <ChevronRight
                  aria-hidden
                  className={cn(
                    'size-3.5 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none',
                    shown && 'rotate-90',
                  )}
                />
              </button>
              <ul
                id={list}
                hidden={!shown}
                className={cn(
                  'mt-0.5 mb-1.5 ml-[18px] gap-px border-l border-sidebar-border pl-1.5',
                  shown && 'grid',
                )}
              >
                {rows.map((one) => {
                  const Icon = one.icon ?? FileText;
                  const active = here && place.row === one.key;
                  const count = badges[one.key] ?? 0;
                  const name = t(`dtvMenu.rows.${one.key}`);
                  return (
                    <li key={one.key}>
                      <Link
                        to={one.path}
                        aria-current={active ? 'page' : undefined}
                        aria-label={
                          count > 0
                            ? t('dtvMenu.waiting', {
                                name,
                                total: capCount(count),
                              })
                            : undefined
                        }
                        onClick={onNavigate}
                        className={cn(
                          ROW,
                          height,
                          active &&
                            'bg-sidebar-primary font-medium text-sidebar-primary-foreground hover:bg-sidebar-primary',
                        )}
                      >
                        <Icon
                          aria-hidden
                          className={cn(
                            'size-4 shrink-0',
                            !active && 'text-muted-foreground',
                          )}
                        />
                        <span className='min-w-0 flex-1 truncate'>{name}</span>
                        <Count value={count} active={active} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** What waits, beside a name; said in words by the name of the row. */
function Count({
  value,
  active = false,
}: {
  readonly value: number;
  readonly active?: boolean;
}): ReactElement | null {
  return value > 0 ? (
    <span
      aria-hidden
      className={cn(
        'shrink-0 rounded-full px-1.5 text-xs leading-[18px] font-semibold tabular-nums',
        active
          ? 'bg-sidebar-primary-foreground/25'
          : 'bg-foreground/8 text-muted-foreground',
      )}
    >
      {capCount(value)}
    </span>
  ) : null;
}
