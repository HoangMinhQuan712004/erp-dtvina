import { useTranslation } from '@nocobase/i18n/client';
import { Settings } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { TONE_CLASSES } from '#components/tone';
import {
  MODULE_MAP,
  moduleByKey,
  ownedPages,
  type ModuleKey,
} from '#lib/module-map';
import { openState } from '#lib/subsystem';

import {
  useRouteAccess,
  useRouteTree,
} from '../../../routing/route-context.js';
import { routeKey } from '../../../routing/route-navigation.js';
import { findRoute } from '../../../layouts/module-navigation.js';
import { COLUMN_LOOK } from '../../settings/permissions/role-page/look.js';
import {
  lowerFirst,
  moduleTypes,
  upperFirst,
  type Right,
  type RightLevel,
} from './model.js';

/** The menu subsystem a row opens, and the pages of the money rows. */
const MENU: Readonly<Record<string, ModuleKey>> = {
  sales: 'sales',
  purchasing: 'purchasing',
  stock: 'stock',
  manufacturing: 'manufacturing',
  assets: 'fixedAssets',
  collect: 'sales',
  pay: 'purchasing',
};
const MONEY_PAGES: Readonly<Record<string, readonly string[]>> = {
  collect: ['salesReceipts', 'accountingPaymentEntries'],
  pay: ['purchasingPayments', 'accountingPaymentEntries'],
};

const LEVEL_LOOK: Readonly<Record<RightLevel, string>> = {
  manage: 'bg-tone-blue-surface text-tone-blue-foreground',
  work: 'bg-tone-green-surface text-tone-green-foreground',
  view: 'bg-muted text-muted-foreground',
};

/** The first page of a row the viewer may open. */
function useFirstPage(): (subsystem: string) => string | undefined {
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  return (subsystem) => {
    if (loading) return undefined;
    const names =
      subsystem === 'settings'
        ? ['settingsHome']
        : (MONEY_PAGES[subsystem] ??
          (MODULE_MAP.some((module) => module.key === MENU[subsystem])
            ? [
                moduleByKey(MENU[subsystem]).home,
                ...ownedPages(moduleByKey(MENU[subsystem])),
              ]
            : []));
    for (const name of names) {
      const route = findRoute(routes, name);
      if (route?.componentLoader && !denied.has(routeKey(route)))
        return route.path;
    }
    return undefined;
  };
}

/** The menu's own subsystems. */
const SUBSYSTEMS = [
  'sales',
  'purchasing',
  'stock',
  'manufacturing',
  'assets',
] as const;
const ORDER: readonly string[] = [...SUBSYSTEMS, 'collect', 'pay', 'settings'];

/**
 * What the menu shows of a subsystem: the pages of its column the viewer may open (the test of `arrangeModules`), by the
 * names the menu writes. Empty when the menu does not show the subsystem.
 */
function useMenuPages(): (subsystem: string) => readonly string[] {
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  return (subsystem) => {
    const module = MODULE_MAP.find((item) => item.key === MENU[subsystem]);
    if (loading || !module) return [];
    const home = findRoute(routes, module.home);
    if (home && 'featureClosed' in home) return [];
    const open = (name: string) => {
      const route = findRoute(routes, name);
      return route && !denied.has(routeKey(route)) ? route : undefined;
    };
    if (!ownedPages(module).some((name) => open(name))) return [];
    return module.column.flatMap((entry) => {
      const rows = entry.kind === 'group' ? entry.rows : [entry];
      return rows.flatMap((row) => {
        if (row.kind === 'heading') return [];
        if (row.kind === 'tabs')
          return row.tabs.some((name) => open(name)) ? [row.title] : [];
        const route = open(row.page);
        const title = row.title ?? route?.navigation?.title;
        return route && title ? [title] : [];
      });
    });
  };
}

/**
 * "Bạn làm được gì": one row per subsystem, the modules it covers and the level held. A subsystem the menu shows with
 * no level of its own reads "Xem" and names only the pages that open, so the two never disagree.
 */
export function RightsCard({
  rights,
  held,
  creates,
}: {
  readonly rights: readonly Right[];
  readonly held: readonly string[];
  readonly creates: readonly string[];
}): ReactElement | null {
  const { t } = useTranslation();
  const firstPage = useFirstPage();
  const menuPages = useMenuPages();
  const seen = SUBSYSTEMS.flatMap((subsystem): Right[] => {
    if (
      rights.some((right) => right.subsystem === subsystem) ||
      !menuPages(subsystem).length
    )
      return [];
    const row = { subsystem, items: [], own: false };
    // A right on one paper ("Đề nghị mua vật tư") gives no level, yet the person does make that paper.
    const made = moduleTypes({ ...row, level: 'work', types: creates }).filter(
      (type) => type !== 'item',
    );
    return [
      made.length
        ? { ...row, level: 'work', types: made }
        : { ...row, level: 'view', types: held },
    ];
  });
  const menuOnly = new Set(
    seen
      .filter((right) => right.level === 'view')
      .map((right) => right.subsystem),
  );
  const rows = [...rights, ...seen].sort(
    (a, b) => ORDER.indexOf(a.subsystem) - ORDER.indexOf(b.subsystem),
  );
  // Few rows stand taller, many stand close (the mock's two shapes).
  const dense = rows.length > 3;
  const name = (right: Right) =>
    right.subsystem === 'settings'
      ? t('personal.me.profile.settings')
      : t(`shortForms.roleLevels.subsystem.${right.subsystem}`);

  const words = (right: Right): string => {
    if (menuOnly.has(right.subsystem))
      return upperFirst(
        menuPages(right.subsystem)
          .slice(0, 3)
          .map((key) => lowerFirst(t(key)))
          .join(', '),
      );
    if (right.subsystem === 'collect' || right.subsystem === 'pay')
      return t(`personal.me.profile.words.${right.subsystem}`);
    if (right.subsystem === 'stock' && right.level === 'view')
      return t('personal.me.profile.words.stockView');
    const list =
      right.subsystem === 'settings'
        ? right.items
            .map((key) =>
              lowerFirst(
                t(`shortForms.rolePage.system.item.${key}`, { defaultValue: '' }),
              ),
            )
            .filter(Boolean)
            .slice(0, 3)
        : moduleTypes(right).map((type) =>
            t(`personal.me.profile.words.${type}`),
          );
    if (!list.length) return '';
    const text = upperFirst(list.join(', '));
    return right.own && right.level !== 'manage'
      ? t('personal.me.profile.words.own', { list: text })
      : text;
  };

  if (!rows.length) return null;
  return (
    <ul className='bg-card divide-y overflow-hidden rounded-[14px] border'>
      {rows.map((right) => {
        const look =
          right.subsystem === 'settings'
            ? { icon: Settings, tone: 'slate' as const }
            : COLUMN_LOOK[right.subsystem as keyof typeof COLUMN_LOOK];
        if (!look) return null;
        const Icon = look.icon;
        const detail = words(right);
        const path = firstPage(right.subsystem);
        const body: ReactNode = (
          <>
            <span
              aria-hidden
              className={cn(
                'flex size-9 shrink-0 items-center justify-center rounded-[10px]',
                TONE_CLASSES[look.tone].soft,
                dense && '@[640px]:size-8',
              )}
            >
              <Icon className='size-[18px]' />
            </span>
            <span className='flex min-w-0 flex-1 flex-col'>
              <b className='text-[15.5px] leading-tight font-semibold @[640px]:text-14'>
                {name(right)}
              </b>
              {detail ? (
                <small className='text-muted-foreground text-[13.5px] leading-[1.4] @[640px]:text-[12.5px]'>
                  {detail}
                </small>
              ) : null}
            </span>
            <span
              className={cn(
                'shrink-0 rounded-[6px] px-[9px] py-[3px] text-[13.5px] font-semibold @[640px]:text-[12.5px]',
                LEVEL_LOOK[right.level],
              )}
            >
              {t(`personal.me.profile.level.${right.level}`)}
            </span>
          </>
        );
        const row = cn(
          'flex min-h-[62px] items-center gap-3 px-3.5 py-2',
          dense && '@[640px]:min-h-[50px] @[640px]:py-1',
        );
        return (
          <li key={right.subsystem}>
            {path ? (
              <Link
                to={path}
                state={openState(MENU[right.subsystem] ?? null)}
                className={cn(row, 'hover:bg-muted/50 focus-visible:bg-muted')}
              >
                {body}
              </Link>
            ) : (
              <div className={row}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
