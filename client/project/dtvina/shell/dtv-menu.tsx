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

/** The groups a person folded, on this device. */
const FOLDED_KEY = 'dtv.menu.folded.v1';

function readFolded(): ReadonlySet<string> {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? '[]');
    return new Set(
      Array.isArray(kept)
        ? kept.filter((key): key is string => typeof key === 'string')
        : [],
    );
  } catch {
    return new Set();
  }
}

/**
 * The groups of the menu. All start open, as in the demo; what a person folds stays folded after a reload. The group of the page
 * on screen opens by itself on arriving there, and may be folded again.
 */
function useFolded(current: string | undefined) {
  const [folded, setFolded] = useState(readFolded);
  const [arrived, setArrived] = useState<string>();
  // Adjusted while rendering, as React recommends over an effect.
  if (current !== arrived) {
    setArrived(current);
    if (current && folded.has(current))
      setFolded(new Set([...folded].filter((key) => key !== current)));
  }
  useEffect(() => {
    try {
      localStorage.setItem(FOLDED_KEY, JSON.stringify([...folded]));
    } catch {
      // Kept for this visit only.
    }
  }, [folded]);
  const toggle = (key: string): void =>
    setFolded((before) => {
      const next = new Set(before);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  return { folded, toggle };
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
  const { folded, toggle } = useFolded(place?.group);
  const height = touch
    ? 'min-h-[44px]'
    : 'min-h-[32px] pointer-coarse:min-h-[44px]';
  return (
    <nav aria-label={label} aria-busy={loading} className='px-2.5 pb-4'>
      <ul className='grid gap-0.5'>
        {groups.map(({ group, rows }) => {
          const shown = !folded.has(group.key);
          const here = place?.group === group.key;
          const list = `dtv-menu-${touch ? 'sheet-' : ''}${group.key}`;
          return (
            <li key={group.key}>
              <button
                type='button'
                aria-expanded={shown}
                aria-controls={list}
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
                <span className='min-w-0 flex-1 truncate'>
                  {t(`dtvMenu.groups.${group.key}`)}
                </span>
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
                        {count > 0 ? (
                          <span
                            aria-hidden
                            className={cn(
                              'shrink-0 rounded-full px-1.5 text-xs leading-[18px] font-semibold tabular-nums',
                              active
                                ? 'bg-sidebar-primary-foreground/25'
                                : 'bg-foreground/8 text-muted-foreground',
                            )}
                          >
                            {capCount(count)}
                          </span>
                        ) : null}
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
