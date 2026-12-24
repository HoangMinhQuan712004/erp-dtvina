import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import {
  DatabaseBackup,
  Hash,
  Image as ImageIcon,
  Phone,
  Settings,
  type LucideIcon,
} from 'lucide-react';
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
} from 'react';

import { EmptyState } from '#components/empty-state';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Skeleton } from '#components/ui/skeleton';
import { brandLogoUrl, useBrand } from '#lib/brand-theme';
import { MODULE_MAP, moduleByKey, type ModuleKey } from '#lib/module-map';
import { matchesSearch } from '#lib/search-text';
import {
  settingsGroups,
  settingsRegionPages,
  type SettingsEntry,
} from '#lib/settings-arrangement';
import { openState } from '#lib/subsystem';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import {
  buildSettingsCatalog,
  routeKey,
} from '../../routing/route-navigation.js';
import { findRoute } from './find-route.js';
import type { RoomKey } from './front/art.js';
import { Columns, FigureRow, type ColumnData } from './front/columns.js';
import { Jobs, type Size } from './front/jobs.js';
import { RecentUsers } from './front/recent-users.js';
import {
  RoomPicture,
  Scene,
  SCENE_HEIGHT,
  type SceneBackup,
  type SceneModule,
  type SceneRoom,
} from './front/scene.js';
import { SettingsSearch, type HitValue } from './front/search.js';
import { useUserPermission } from './hooks.js';
import { broken, read, type JobKey, type Part } from './settings-attention.js';
import { JobsSkeleton } from './settings-home-parts.js';
import {
  settingsSearchIndex,
  routeText,
  type SettingHit,
} from './settings-search-model.js';
import { useSettingsFront } from './use-settings-attention.js';
import './front/house.css';

/** The order the rooms of the top floor stand in. */
const MODULE_ORDER: readonly ModuleKey[] = [
  'purchasing',
  'sales',
  'stock',
  'manufacturing',
  'fixedAssets',
  'accounting',
];

/** The pages a room stands for: it is there when the viewer may open one of them. */
const ROOM_PAGES: Readonly<Record<RoomKey, readonly string[]>> = {
  company: ['accountingCompany', 'settingsFeatures'],
  people: ['settingsUsers', 'settingsOrganization', 'settingsPermissions'],
  documents: ['processManagement', 'numberingSettings'],
  server: ['systemStatus', 'agents'],
};
const ROOM_ORDER: readonly RoomKey[] = [
  'company',
  'people',
  'documents',
  'server',
];

/**
 * The front page of System settings (owner, 2026-12-23): a house drawn from the company's own numbers, the numbers under
 * each room, and the jobs still to do. It replaces the list of pages; every page is still one search or one click of the
 * settings column away. Everything shown follows the viewer's permissions.
 *
 * Application change: replaces the template's card home (settings-navigation.md).
 */
export default function SettingsHomePage(): ReactElement {
  const { t } = useTranslation();
  const routes = useRouteTree();
  const { denied, loading } = useRouteAccess();
  const catalog = useMemo(
    () => buildSettingsCatalog(routes, denied),
    [routes, denied],
  );
  const groups = useMemo(
    () =>
      settingsGroups(
        catalog,
        settingsRegionPages(routes, (route) => !denied.has(routeKey(route))),
      ),
    [catalog, routes, denied],
  );
  const entries = useMemo(
    () =>
      new Map(
        groups.flatMap((group) =>
          group.entries.map((entry) => [entry.key, entry] as const),
        ),
      ),
    [groups],
  );
  const search = useCallback(
    () => settingsSearchIndex(t, groups, catalog, denied),
    [t, groups, catalog, denied],
  );
  if (loading || groups.length === 0)
    return (
      <PageContainer className='space-y-[16px] sm:space-y-[16px] md:p-[24px]'>
        <PageHeader title={t('settings.title')} />
        {loading ? (
          <Loading />
        ) : (
          <EmptyState
            icon={Settings}
            tone='slate'
            title={t('settings.home.empty')}
            description={t('settingsHome.emptyDescription')}
          />
        )}
      </PageContainer>
    );
  return <Front entries={entries} denied={denied} search={search} />;
}

/** How wide the page's content is. */
function useWidth(): [(node: HTMLDivElement | null) => void, number] {
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(1100);
  useLayoutEffect(() => {
    if (!node) return;
    const measure = () => {
      if (node.clientWidth > 0) setWidth(node.clientWidth);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return [setNode, width];
}

const sizeOf = (width: number): Size =>
  width >= 1000 ? 'l' : width >= 800 ? 'm' : width >= 600 ? 's' : 'p';

function Front({
  entries,
  denied,
  search,
}: {
  readonly entries: ReadonlyMap<string, SettingsEntry>;
  readonly denied: ReadonlySet<string>;
  readonly search: () => (query: string) => SettingHit[];
}): ReactElement {
  const { t, i18n } = useTranslation();
  const routes = useRouteTree();
  const front = useSettingsFront(entries, routes);
  const brand = useBrand();
  const [ref, width] = useWidth();
  const size = sizeOf(width);
  const [lit, setLit] = useState<RoomKey>();
  const [hot, setHot] = useState<JobKey>();
  const canAddUsers = useUserPermission('create');
  const page = useRef<HTMLDivElement>(null);

  const { data, loading } = front;
  const company = read(data?.company);
  const people = read(data?.people);
  const organization = read(data?.organization);

  const path = (key: string) => entries.get(key)?.route.path;
  const rooms: SceneRoom[] = ROOM_ORDER.flatMap((key) => {
    const first = ROOM_PAGES[key].find((name) => entries.has(name));
    return first
      ? [{ key, name: t(`settingsFront.rooms.${key}`), to: path(first) }]
      : [];
  });

  const installed =
    data?.modules ??
    MODULE_MAP.filter(
      (module) => module.key !== 'accounting' || brand.books,
    ).map((module) => ({ key: module.key, enabled: true }));
  const modules: SceneModule[] = MODULE_ORDER.flatMap((key) => {
    const module = installed.find((item) => item.key === key);
    if (!module) return [];
    const home = findRoute(routes, moduleByKey(key).home);
    const name = t(moduleByKey(key).title);
    return [
      {
        key,
        name: module.enabled ? name : t('settingsFront.moduleOff', { name }),
        off: !module.enabled,
        to: module.enabled
          ? home && !denied.has(routeKey(home))
            ? home.path
            : undefined
          : path('settingsFeatures'),
      },
    ];
  });

  const check = (key: 'backup' | 'disk' | 'ai') =>
    front.status?.checks.find((item) => item.key === key);
  const backupCheck = check('backup');
  const backupAt = backupCheck?.params?.at;
  const backup: SceneBackup | undefined =
    !backupCheck || loading
      ? undefined
      : (backupCheck.level === 'ok' || backupCheck.code === 'noOffsite') &&
          backupAt
        ? {
            ok: true,
            label: t('settingsFront.backupAt', {
              time: new Intl.DateTimeFormat('vi-VN', {
                hour: '2-digit',
                minute: '2-digit',
              }).format(new Date(backupAt)),
            }),
          }
        : { ok: false, label: t('settingsFront.backupMissing') };

  // One number. `undefined`: still being read. `null`: could not be read. `false`: the server says this viewer has no
  // such number, so its line is left out.
  const figure = <T extends object>(
    part: Part<T> | undefined,
    say: (value: T) => string,
  ): string | null | undefined | false => {
    if (!data) return front.frontFailed ? null : undefined;
    if (part === undefined) return false;
    return broken(part) ? null : say(part as T);
  };
  const status = (say: () => string): string | null | undefined =>
    front.status ? say() : front.statusFailed ? null : undefined;
  const row = (
    key: string,
    of: string,
    label: string,
    value: string | null | undefined | false,
  ): ColumnData['rows'] =>
    value === false || !entries.has(of)
      ? []
      : [{ key, label, value, to: path(of) }];

  const numberingType = read(data?.numbering)?.type;
  const peopleRows = [
    ...row(
      'users',
      'settingsUsers',
      t('settingsFront.figures.users'),
      figure(data?.people, (value) =>
        value.total <= 1
          ? t('settingsFront.figures.onlyYou')
          : t('settingsFront.figures.people', { count: value.total }),
      ),
    ),
    ...row(
      'units',
      'settingsOrganization',
      t('settingsFront.figures.units'),
      figure(data?.organization, (value) =>
        value.units === 0
          ? t('settingsFront.figures.noUnits')
          : t('settingsFront.figures.unitCount', { count: value.units }),
      ),
    ),
  ];
  const columnRows: Readonly<Record<RoomKey, ColumnData['rows']>> = {
    company: [
      ...row(
        'taxId',
        'accountingCompany',
        t('settingsFront.figures.taxId'),
        figure(
          data?.company,
          (value) => value.taxId || t('settingsFront.figures.empty'),
        ),
      ),
      ...row(
        'features',
        'settingsFeatures',
        t('settingsFront.figures.features'),
        figure(data?.features, (value) =>
          value.on === value.total
            ? t('settingsFront.figures.allOn', { total: value.total })
            : t('settingsFront.figures.someOn', value),
        ),
      ),
    ],
    people: peopleRows.length
      ? peopleRows
      : row(
          'roles',
          'settingsPermissions',
          t('settingsFront.figures.roles'),
          figure(data?.roles, (value) =>
            t('settingsFront.figures.roleCount', { count: value.custom }),
          ),
        ),
    documents: [
      ...row(
        'approvals',
        'processManagement',
        t('settingsFront.figures.approvals'),
        figure(data?.approvals, (value) =>
          value.types === 0
            ? t('settingsFront.figures.noTypes')
            : t('settingsFront.figures.typeCount', { count: value.types }),
        ),
      ),
      ...row(
        'numbering',
        'numberingSettings',
        t(
          numberingType === 'purchaseOrder'
            ? 'settingsFront.figures.nextPurchase'
            : 'settingsFront.figures.nextSale',
        ),
        figure(
          data?.numbering,
          (value) => value.next ?? t('settingsFront.figures.unnumbered'),
        ),
      ),
    ],
    server: [
      ...row(
        'disk',
        'systemStatus',
        t('settingsFront.figures.disk'),
        status(() => {
          const free = check('disk')?.params?.gigabytes;
          return free === undefined
            ? t('settingsFront.figures.unknown')
            : t('settingsFront.figures.gigabytes', { size: Number(free) });
        }),
      ),
      ...(entries.has('systemStatus')
        ? [
            {
              key: 'ai',
              label: t('settingsFront.figures.assistant'),
              value: status(() => {
                const code = check('ai')?.code;
                return t(
                  `settingsFront.figures.ai.${code === 'none' || code === 'ok' || code === 'offline' ? code : 'unknown'}`,
                );
              }),
              to: path('agents') ?? path('systemStatus'),
            },
          ]
        : []),
    ],
  };
  const columns: ColumnData[] = rooms
    .map((room) => ({
      key: room.key,
      title: room.name,
      rows: columnRows[room.key],
    }))
    .filter((column) => column.rows.length > 0);
  const shownRooms = rooms.filter((room) =>
    columns.some((column) => column.key === room.key),
  );

  // While loading the house stands with everything in it, faded: nothing is claimed to be missing yet.
  const roomState = loading
    ? { people: 3, phone: true }
    : {
        people: Math.min(3, people?.total ?? 0),
        phone: Boolean(company?.phone),
      };
  const sceneCompany = {
    name: company?.name || brand.companyName,
    logo:
      brand.hasLogo && brand.version ? brandLogoUrl(brand.version) : undefined,
  };

  // The things the front page itself talks about (logo, telephone, tax ID, backup) have no entry of their own in the
  // search catalogue where the accounting rows are off, so the box would not find what its own hint names.
  const companyPath = path('accountingCompany');
  const serverPath = path('systemStatus');
  const companyName = entries.get('accountingCompany')?.route;
  const serverName = entries.get('systemStatus')?.route;
  const companyWhere = companyName ? routeText(t, companyName) : '';
  const serverWhere = serverName ? routeText(t, serverName) : '';
  const build = useCallback(() => {
    const base = search();
    const own = (
      key: string,
      where: string,
      to: string | undefined,
      icon: LucideIcon,
      title: string,
      words: string,
    ) =>
      to
        ? [
            {
              words: `${title} ${words}`,
              hit: {
                key: `front:${key}`,
                title,
                where,
                path: `${to}#${key}`,
                state: openState(null),
                icon,
                tone: 'slate' as const,
              },
            },
          ]
        : [];
    const extra = [
      ...own(
        'companyLogo',
        companyWhere,
        companyPath,
        ImageIcon,
        t('settingsFront.search.own.logo'),
        t('settingsFront.search.own.logoWords'),
      ),
      ...own(
        'phoneNo',
        companyWhere,
        companyPath,
        Phone,
        t('settingsFront.search.own.phone'),
        t('settingsFront.search.own.phoneWords'),
      ),
      ...own(
        'taxId',
        companyWhere,
        companyPath,
        Hash,
        t('settingsFront.search.own.taxId'),
        t('settingsFront.search.own.taxIdWords'),
      ),
      ...own(
        'backup',
        serverWhere,
        serverPath,
        DatabaseBackup,
        t('settingsFront.search.own.backup'),
        t('settingsFront.search.own.backupWords'),
      ),
    ];
    return (query: string): SettingHit[] => {
      const mine = extra
        .filter((item) => matchesSearch(item.words, query))
        .map((item) => item.hit);
      return [
        ...mine,
        ...base(query).filter(
          (hit) => !mine.some((other) => other.path === hit.path),
        ),
      ];
    };
  }, [search, t, companyWhere, serverWhere, companyPath, serverPath]);

  const valueOf = (hit: SettingHit): HitValue | undefined => {
    const [hitPath, field] = hit.path.split('#');
    const set = (text: string): HitValue =>
      text ? { text } : { text: t('settingsFront.search.notSet'), empty: true };
    if (field === 'backup' && hitPath === serverPath && front.status) {
      return set(
        backupCheck?.level === 'ok' && backupAt
          ? new Intl.DateTimeFormat(i18n.language, {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            }).format(new Date(String(backupAt)))
          : '',
      );
    }
    if (field && company && hitPath === path('accountingCompany')) {
      if (field === 'companyLogo')
        return company.hasLogo
          ? { text: t('settingsFront.search.set') }
          : set('');
      if (field === 'taxId') return set(company.taxId);
      if (field === 'phoneNo') return set(company.phone);
      if (field === 'address') return set(company.address);
      if (field === 'companyName') return set(company.name);
    }
    if (field) return undefined;
    if (hitPath === path('settingsUsers') && people)
      return {
        text: t('settingsFront.figures.people', { count: people.total }),
      };
    if (hitPath === path('settingsOrganization') && organization)
      return {
        text: t('settingsFront.figures.unitCount', {
          count: organization.units,
        }),
      };
    return undefined;
  };

  const jobs = front.open;
  const urgent = jobs.filter((job) => job.urgent).length;
  const calm = !loading && !front.incomplete && jobs.length === 0;
  const toUrgent = () => {
    const first = jobs.find((job) => job.urgent);
    if (!first) return;
    setHot(first.key);
    const node = page.current?.querySelector(`[data-job="${first.key}"]`);
    node?.scrollIntoView?.({
      block: 'center',
      behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
        ? 'auto'
        : 'smooth',
    });
    node
      ?.querySelector<HTMLElement>('a, button')
      ?.focus({ preventScroll: true });
  };

  const title = loading ? (
    <>
      <span className='sr-only'>{t('settings.title')}</span>
      <Skeleton className='h-[26px] w-[372px] max-w-full' />
    </>
  ) : jobs.length === 0 ? (
    t(
      front.incomplete
        ? 'settingsFront.title.unread'
        : 'settingsFront.title.calm',
    )
  ) : urgent ? (
    <>
      {t('settingsFront.title.jobsBefore', { count: jobs.length })}{' '}
      <button
        type='button'
        className='rounded-md text-destructive underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-[44px]'
        onClick={toUrgent}
      >
        {t('settingsFront.title.urgent', { count: urgent })}
      </button>
    </>
  ) : (
    t('settingsFront.title.jobs', { count: jobs.length })
  );

  const showLater = () =>
    void front.postpone(
      front.later.map((job) => job.key),
      false,
    );
  const usersPath = path('settingsUsers');
  const jobArea = loading ? (
    <JobsSkeleton />
  ) : calm && usersPath ? (
    <RecentUsers
      to={usersPath}
      canCreate={canAddUsers}
      wide={size === 'l'}
      later={front.later.length}
      onShowLater={showLater}
    />
  ) : (
    <Jobs
      jobs={jobs}
      later={front.later.length}
      size={size}
      hot={hot}
      incomplete={front.incomplete}
      onLater={(key) => void front.postpone([key], true)}
      onShowLater={showLater}
      onSaved={front.reload}
      onReload={front.reload}
    />
  );

  const house = size === 'l' || size === 'm';
  return (
    <section
      ref={page}
      className={cn(
        'laptop-zoom settings-house min-h-full w-full text-[14px] bg-[linear-gradient(var(--h-bg),transparent_372px)]',
        size === 'p' && 'px-[16px] pt-[14px] pb-[16px]',
        size === 's' && 'px-[20px] pt-[16px] pb-[24px]',
        size === 'm' && 'px-[24px] pt-[18px] pb-[24px]',
        size === 'l' && 'px-[29px] pt-[20px] pb-[16px]',
      )}
    >
      {/* 1320px on the screen: on a laptop the page is drawn at 87.5%, so the box is wider before the zoom. */}
      <div
        ref={ref}
        className='mx-auto w-full max-w-[calc(1320px/var(--drawer-zoom,1))]'
      >
        <div
          className={cn(
            'mb-[15px] flex justify-between gap-[16px]',
            size === 'p'
              ? 'flex-col gap-[12px]'
              : 'h-[40px] items-center pointer-coarse:h-[44px]',
          )}
        >
          <h1
            aria-busy={loading || undefined}
            className={cn(
              'min-w-0 font-bold tracking-[-0.018em]',
              size === 'p' && 'text-[20px] leading-[28px]',
              size === 's' && 'text-[28px] leading-[36px] whitespace-nowrap',
              house && 'text-[28px] leading-[36px] whitespace-nowrap',
            )}
          >
            {title}
          </h1>
          <SettingsSearch
            placeholder={t(
              size === 'l' || size === 'p'
                ? 'settingsFront.search.hint'
                : 'settingsFront.search.hintShort',
            )}
            build={build}
            valueOf={valueOf}
            className={cn(
              'shrink-0',
              size === 'l' && 'w-[372px]',
              size === 'm' && 'w-[330px]',
              size === 's' && 'w-[286px]',
              size === 'p' && 'w-full',
            )}
          />
        </div>
        {house ? (
          <>
            <div
              className={cn('overflow-hidden', loading && 'opacity-50')}
              style={{ height: SCENE_HEIGHT }}
            >
              <Scene
                width={width}
                modules={modules}
                rooms={shownRooms}
                company={sceneCompany}
                state={roomState}
                backup={backup}
                lit={lit}
                onLit={setLit}
              />
            </div>
            <div className='mb-[20px]'>
              <Columns
                columns={columns}
                stacked={size === 'm'}
                lit={lit}
                onLit={setLit}
                onReload={front.reload}
              />
            </div>
            {jobArea}
          </>
        ) : (
          <div className={size === 's' ? 'space-y-[20px]' : 'space-y-[10px]'}>
            {jobArea}
            <div
              className={cn(
                'grid',
                size === 's'
                  ? 'grid-cols-2 gap-[16px]'
                  : 'grid-cols-1 gap-[10px]',
              )}
            >
              {columns.map((column) => (
                <section
                  key={column.key}
                  aria-label={column.title}
                  data-room={column.key}
                  className={cn(
                    'overflow-hidden border border-(--h-bd) bg-card shadow-sm',
                    size === 's' ? 'rounded-2xl' : 'rounded-[14px]',
                  )}
                >
                  {size === 's' ? (
                    <>
                      <div className='flex justify-center bg-gradient-to-b from-card to-(--h-tint)'>
                        <RoomPicture
                          room={column.key}
                          width={Math.floor((width - 16) / 2) - 2}
                          height={142}
                          scale={1}
                          state={roomState}
                          backup={backup}
                        />
                      </div>
                      <h2 className='px-[16px] py-[10px] text-[15px] leading-[20px] font-[650]'>
                        {column.title}
                      </h2>
                    </>
                  ) : (
                    <div className='flex h-[92px] items-center gap-[16px] border-b border-(--h-bd) bg-gradient-to-r from-(--h-tint) to-card'>
                      <RoomPicture
                        room={column.key}
                        width={176}
                        height={92}
                        scale={0.66}
                        state={roomState}
                      />
                      <h2 className='text-[15px] leading-[20px] font-[650]'>
                        {column.title}
                      </h2>
                    </div>
                  )}
                  {column.rows.map((item) => (
                    <FigureRow
                      key={item.key}
                      row={item}
                      stacked={false}
                      onReload={front.reload}
                    />
                  ))}
                </section>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
