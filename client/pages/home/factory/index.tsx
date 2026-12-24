import { useTranslation } from '@nocobase/i18n/client';
import { PlusIcon, SparklesIcon } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, useSearchParams } from 'react-router';

import { useMediaQuery } from '#components/list-detail/layout';
import { moduleByKey, type ModuleKey } from '#lib/module-map';
import { type RouteNavigationItem } from '../../../routing/route-navigation.js';
import { openState } from '#lib/subsystem';
import { useListData } from '#hooks/use-list-data';

import {
  tasksPath,
  type TaskItem,
  type TaskPage,
} from '../../../components/approval/model.js';
import { railTarget } from '../../../layouts/module-navigation.js';
import {
  useRouteAccess,
  useRouteTree,
} from '../../../routing/route-context.js';
import { buildRouteNavigation } from '../../../routing/route-navigation.js';
import { WORK_KEYS, type HomeSummary } from '../model.js';
import { WORK, useWorkTarget } from '../work.js';
import { FactoryMap, type MapZone } from './map.js';
import {
  isZone,
  MAP_RATIO,
  TABS,
  ZONES,
  type HomeWork,
  type TabKey,
  type WorkRow,
  type ZoneKey,
} from './model.js';
import { PanelBox, WorkTabs, type OpenKind } from './panel.js';
import { QuickBar, QuickBottom } from './quick.js';
import { useQuickItems } from './use-quick.js';
import { ZonePanel } from './zone.js';

/** The kinds of document whose changes make the work of the page read again. */
const SCOPES = [
  'documents/salesOrder',
  'documents/purchaseOrder',
  'documents/salesInvoice',
  'documents/purchaseInvoice',
  'documents/deliveryNote',
  'documents/purchaseReceipt',
  'documents/materialRequest',
  'documents/workOrder',
  'documents/stockEntry',
];

/** The panel is this wide beside the picture at every size from 1024 up (mau-trang-chu/ve-5b.mjs). */
const PANEL = '326px';

/**
 * Trang chủ "Nhà máy hôm nay" (mau-trang-chu/tr5-*.png), the home page of a company whose books are switched off: the
 * factory drawn as one picture with a label on each area, and a panel with the late work, the documents to approve and
 * the work left open. Pressing an area changes the panel to that area (kept in the address, so coming back from a record
 * finds it open). Each module is read through the answer of `accounting/homeWork`, which asks the modules' own boards, so
 * a figure here is the figure on the module's overview.
 *
 * Application change (`.agents/rules/shell.md`, "Trang chủ"): used by `pages/home/index.tsx` when Kế toán is off. With the
 * first setup open the older page with its setup block is shown, as before.
 */
export function FactoryHome({
  lead,
}: {
  /** The folded first-setup strip, when there is one; it stands over the page. */
  readonly lead?: ReactNode;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const wide = useMediaQuery('(min-width: 1024px)');
  const [params, setParams] = useSearchParams();
  const [expanded, setExpanded] = useState(false);
  const [chosenTab, setChosenTab] = useState<TabKey | null>(null);

  const approvalTasks = useListData<{ data: TaskPage<TaskItem> }>(
    tasksPath({ view: 'pending', limit: 6 }),
    { remember: true, scopes: ['approvals'] },
  );
  const approvalCount = useListData<{
    data: { pending: number; ever: boolean };
  }>('approvals/tasks/count', { remember: true, scopes: ['approvals'] });
  const summary = useListData<{ data: HomeSummary }>(
    'accounting/homeSummary?detail=true',
    {
      remember: true,
      scopes: ['documents/salesInvoice', 'documents/purchaseInvoice'],
    },
  );
  const quick = useQuickItems(wide ? 4 : 3);
  const target = useWorkTarget();

  // The areas this person may open: the modules with a place in their menu, in the order of the labels. The menu already
  // leaves out the pages their rights close, so an area they have no entry in has no label and no late work in the list.
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const doors = useMemo(() => {
    const found = new Map<
      ModuleKey,
      { to: string; entries: { to: string; title: string }[] }
    >();
    const leaves = (item: RouteNavigationItem): RouteNavigationItem[] =>
      item.children.length ? item.children.flatMap(leaves) : [item];
    for (const item of buildRouteNavigation(routes, denied))
      if (item.subsystem) {
        const route = railTarget(item);
        if (!route) continue;
        const entries = (
          item.children.length ? item.children.flatMap(leaves) : []
        )
          .flatMap((leaf) => {
            const target = railTarget(leaf);
            const title = leaf.route.navigation?.title;
            return target && typeof title === 'string'
              ? [{ to: target.path, title: t(title) }]
              : [];
          })
          // The same page is one entry, however many menus list it.
          .filter(
            (one, at, all) => all.findIndex((x) => x.to === one.to) === at,
          );
        found.set(item.subsystem, { to: route.path, entries });
      }
    return found;
  }, [routes, denied, t]);
  const mine = useMemo(
    () => ZONES.filter(({ module }) => doors.has(module)).map(({ key }) => key),
    [doors],
  );

  const work = useListData<{ data: HomeWork }>(
    `accounting/homeWork?modules=${mine.join(',')}`,
    {
      remember: true,
      scopes: SCOPES,
      active: mine.length > 0,
    },
  );
  const data = work.data?.data;
  const zones: readonly MapZone[] = useMemo(
    () =>
      ZONES.flatMap(({ key, module }) => {
        const figure = data?.zones.find((zone) => zone.key === key);
        return doors.has(module)
          ? [
              {
                key,
                name: t(moduleByKey(module).title),
                total: figure?.total,
                late: figure?.late,
              },
            ]
          : [];
      }),
    [data, doors, t],
  );
  // Whoever has only one area sees it open, with nothing to close to.
  const alone = zones.length === 1 ? zones[0].key : null;

  const asked = params.get('zone');
  const zone: ZoneKey | null =
    alone ??
    (isZone(asked) && zones.some((one) => one.key === asked) ? asked : null);
  const step = zone ? params.get('step') : null;
  const setZone = useCallback(
    (next: ZoneKey | null, nextStep: string | null = null) =>
      setParams(
        (current) => {
          const out = new URLSearchParams(current);
          if (next) out.set('zone', next);
          else out.delete('zone');
          if (next && nextStep) out.set('step', nextStep);
          else out.delete('step');
          return out;
        },
        { replace: true },
      ),
    [setParams],
  );
  const pick = (key: ZoneKey): void =>
    setZone(alone || zone !== key ? key : null);
  // Esc closes the area, back to the three tabs.
  useEffect(() => {
    if (!zone || alone) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) setZone(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zone, alone, setZone]);

  // "Còn dở": the kinds of work the summary puts in its open group.
  const open = useMemo(() => {
    const figures = summary.data?.data;
    if (!figures) return undefined;
    const rows: OpenKind[] = WORK_KEYS.flatMap((key) => {
      const figure = figures[key];
      return figure?.group === 'open' && figure.count > 0
        ? [
            {
              key,
              icon: WORK[key].icon,
              label: t(`homeDashboard.todo.items.${key}`),
              count: figure.count,
              to: target(key),
            },
          ]
        : [];
    });
    return { count: rows.reduce((sum, row) => sum + row.count, 0), rows };
  }, [summary.data, target, t]);

  // A read that failed counts nothing rather than leaving the page waiting for it.
  const approvals =
    approvalTasks.data && approvalCount.data
      ? {
          count: approvalCount.data.data.pending,
          rows: approvalTasks.data.data.items,
        }
      : approvalTasks.error || approvalCount.error
        ? { count: 0, rows: [] }
        : undefined;
  const late = mine.length ? data?.late : { count: 0, rows: [] as WorkRow[] };
  const openCount = summary.error && !summary.data ? 0 : open?.count;
  // The tabs this person can have: the work of their modules, approvals if any flow has ever asked them, what is left open.
  const approver = approvalCount.data?.data.ever ?? false;
  const tabs: readonly TabKey[] = TABS.filter((key) =>
    key === 'late'
      ? mine.length > 0
      : key === 'approval'
        ? approver || (approvals?.count ?? 0) > 0
        : mine.length > 0 || (openCount ?? 0) > 0,
  );
  const counts: Record<TabKey, number | undefined> = {
    late: late?.count,
    approval: approvals?.count,
    open: openCount,
  };
  const settled = tabs.every((key) => counts[key] !== undefined);
  const firstBusy = tabs.find((key) => (counts[key] ?? 0) > 0);
  const tab: TabKey =
    chosenTab && tabs.includes(chosenTab)
      ? chosenTab
      : settled && firstBusy
        ? firstBusy
        : (tabs[0] ?? 'late');
  const nothing =
    settled &&
    !firstBusy &&
    tabs.length > 0 &&
    zones.every((one) => !one.total) &&
    !(late?.rows.length ?? 0);
  const noAccess = tabs.length === 0 && zones.length === 0;

  // The day the page was opened; a page left open overnight shows it until the next visit.
  const [opened] = useState(() => new Date());
  const today = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(opened),
    [i18n.language, opened],
  );
  const currency = data?.currency ?? 'VND';
  const retry = (): void => {
    void work.reload();
    void approvalTasks.reload();
    void approvalCount.reload();
    void summary.reload();
  };

  const zoneName = zone
    ? (zones.find((one) => one.key === zone)?.name ?? '')
    : '';
  const door = zone
    ? doors.get(ZONES.find((one) => one.key === zone)!.module)
    : undefined;
  const panel = (
    <PanelBox
      aria-label={zone ? zoneName : t('homeFactory.tabsLabel')}
      className={
        wide
          ? 'absolute top-5 right-5 max-h-[calc(100cqh-98px)] w-(--panel)'
          : 'relative z-10 -mt-3.5 rounded-t-[18px] rounded-b-none border-b-0 shadow-lg sm:mx-4 sm:mt-3 sm:rounded-b-[14px] sm:border-b'
      }
    >
      {zone && door ? (
        <ZonePanel
          zone={zone}
          name={zoneName}
          step={step}
          currency={currency}
          // With one entry in the module the foot names it and goes straight there.
          enter={{
            to: door.entries.length === 1 ? door.entries[0].to : door.to,
            state: openState(ZONES.find((one) => one.key === zone)!.module),
            only: door.entries.length === 1 ? door.entries[0].title : undefined,
          }}
          entries={door.entries}
          bare={Boolean(data) && !data?.zones.some((one) => one.key === zone)}
          onStep={(next) => setZone(zone, next)}
          onClose={alone ? undefined : () => setZone(null)}
        />
      ) : noAccess ? (
        <NoAccess />
      ) : nothing ? (
        <NoWork quick={wide ? quick.items : []} />
      ) : (
        <WorkTabs
          tab={tab}
          tabs={tabs}
          onTab={(next) => {
            setChosenTab(next);
            setExpanded(false);
          }}
          expanded={expanded}
          onExpand={setExpanded}
          late={late ? { count: late.count, rows: late.rows } : undefined}
          currency={currency}
          approvals={approvals}
          open={openCount === 0 ? { count: 0, rows: [] } : open}
          failed={Boolean(work.error) && !work.data && mine.length > 0}
          onRetry={retry}
        />
      )}
    </PanelBox>
  );

  const heading = (
    <header
      className={
        wide
          ? 'absolute top-5.5 left-7 z-10'
          : 'px-4 pt-4 pb-1 sm:px-6 max-sm:sr-only'
      }
    >
      <h1 className='font-heading text-28 leading-8 font-bold tracking-[-0.7px]'>
        {t('homeFactory.title')}
      </h1>
      <p className='mt-0.5 text-sm text-muted-foreground'>{today}</p>
    </header>
  );

  const map = <FactoryMap zones={zones} selected={zone} onPick={pick} />;
  const surface = {
    background:
      'radial-gradient(900px 560px at 38% 46%, var(--home-glow-center) 0%, var(--home-glow-mid) 58%, var(--home-glow-edge) 100%)',
  } satisfies CSSProperties;

  if (wide)
    return (
      <div
        data-slot='factory-home'
        style={surface}
        className='flex h-full min-h-[34rem] flex-col'
      >
        {lead ? <div className='shrink-0 px-6 pt-4'>{lead}</div> : null}
        <div
          className='relative min-h-0 flex-1'
          style={
            {
              containerType: 'size',
              '--panel': PANEL,
            } as CSSProperties
          }
        >
          {heading}
          <div className='absolute inset-0 flex items-center'>
            <div
              style={{
                width: `min(calc(100cqw - var(--panel) + 33px), calc(100cqh * ${MAP_RATIO}))`,
                marginLeft: -14,
              }}
            >
              {map}
            </div>
          </div>
          {nothing || noAccess ? null : (
            <QuickBar
              items={quick.items}
              loading={quick.loading}
              // At the right edge under the panel (mau-trang-chu/ve-5b.mjs).
              className='absolute right-5 bottom-5 z-10'
            />
          )}
          {panel}
        </div>
      </div>
    );

  return (
    <div
      data-slot='factory-home'
      style={surface}
      className='flex min-h-full flex-col'
    >
      {lead ? <div className='shrink-0 px-4 pt-4 sm:px-6'>{lead}</div> : null}
      {heading}
      <div className='relative overflow-hidden max-sm:h-75'>
        <div className='max-sm:absolute max-sm:top-5.5 max-sm:left-1/2 max-sm:w-[max(108%,420px)] max-sm:-translate-x-1/2 sm:mx-auto sm:w-full sm:max-w-[880px]'>
          {map}
        </div>
      </div>
      {panel}
      <div className='flex-1' />
      <QuickBottom items={quick.items} loading={quick.loading} />
    </div>
  );
}

/** Nothing waits anywhere: one sentence, and the buttons that make something. */
function NoWork({
  quick,
}: {
  readonly quick: readonly { type: string; title: string; path: string }[];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div className='flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center'>
      <span
        aria-hidden
        className='grid size-12 place-items-center rounded-[14px] bg-accent text-accent-foreground'
      >
        <SparklesIcon className='size-6' />
      </span>
      <h2 className='text-20 leading-6 font-bold'>
        {t('homeFactory.nothing')}
      </h2>
      {quick.length ? (
        <p className='text-sm text-muted-foreground'>
          {t('homeFactory.nothingHint')}
        </p>
      ) : null}
      {quick.length ? (
        <div className='mt-2 flex w-full flex-col gap-2'>
          {quick.map((item) => (
            <Link
              key={item.type}
              to={item.path}
              className='inline-flex h-11 items-center justify-center gap-1.5 rounded-[10px] border border-input text-sm font-semibold outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50'
            >
              <PlusIcon aria-hidden className='size-4 text-primary' />
              {t(item.title)}
            </Link>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** The person has a place in no module: one sentence, no error. */
function NoAccess(): ReactElement {
  const { t } = useTranslation();
  return (
    <div className='flex flex-col items-center gap-2 px-6 py-8 text-center'>
      <h2 className='text-15 leading-5 font-bold'>
        {t('homeFactory.noAccess')}
      </h2>
      <p className='text-13 text-muted-foreground'>
        {t('homeFactory.noAccessHint')}
      </p>
    </div>
  );
}
