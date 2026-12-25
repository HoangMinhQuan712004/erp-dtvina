import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronRight,
  ClipboardList,
  Factory,
  ListTree,
  PackageCheck,
  PackageMinus,
  PackageX,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import type { DocumentRecord } from '#components/document-list';
import type { DocumentStatus } from '#components/document-status';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { TONE_CLASSES, type Tone } from '#components/tone';
import { Skeleton } from '#components/ui/skeleton';
import { useDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import { useRouteAccess } from '../../routing/route-context.js';
import { textOf } from '../catalogs/form-model.js';
import { useCatalogLinks } from '../catalogs/links.js';
import { CARD } from '../catalogs/module-home.js';
import { useSubsystemMenu } from '../subsystem-home/menu.js';
import { Overview } from '../subsystem-home/overview.js';
import { BOM_KEY } from './bom/model.js';
import { JOB_CARD_KEY } from './job-card/model.js';
import { WorkChip } from './job-card/status.js';
import { CONSUMPTION_KEY, ENTRY_KEY, TRANSFER_KEY } from './paper/model.js';
import { PaperChip } from './paper/status.js';
import { dayText, itemsLabel, WORK_ORDER_KEY } from './work-order/model.js';
import { WorkOrderChip } from './work-order/status.js';
import { momentText } from '#lib/day-text';

/** `GET /api/manufacturing/home` (server/manufacturing/home.ts): a figure the viewer may not see is not in the answer. */
interface HomeData {
  readonly late?: {
    readonly count: number;
    readonly number: string | null;
    readonly days: number;
  };
  readonly notStarted?: {
    readonly count: number;
    readonly earliest: string | null;
  };
  readonly pausedCards?: { readonly count: number };
  readonly drafts?: {
    readonly transfer: number;
    readonly entry: number;
    readonly consumption: number;
  };
}

interface TypeSpec {
  /** The route of its list: the type is asked only when the viewer may open it. */
  readonly route: string;
  readonly path: string;
  readonly icon: LucideIcon;
}

const TYPES: Readonly<Record<string, TypeSpec>> = {
  [WORK_ORDER_KEY]: {
    route: 'manufacturingWorkOrders',
    path: '/manufacturing/work-orders',
    icon: Factory,
  },
  [JOB_CARD_KEY]: {
    route: 'manufacturingJobCards',
    path: '/manufacturing/job-cards',
    icon: ClipboardList,
  },
  [TRANSFER_KEY]: {
    route: 'manufacturingTransfers',
    path: '/manufacturing/transfers',
    icon: PackageMinus,
  },
  [ENTRY_KEY]: {
    route: 'manufacturingEntries',
    path: '/manufacturing/entries',
    icon: PackageCheck,
  },
  [CONSUMPTION_KEY]: {
    route: 'manufacturingConsumptions',
    path: '/manufacturing/consumptions',
    icon: PackageX,
  },
  [BOM_KEY]: {
    route: 'manufacturingBoms',
    path: '/manufacturing/boms',
    icon: ListTree,
  },
};
const RECENT = 6;
const ROW =
  'flex min-h-13 min-w-0 items-center gap-3 rounded-lg px-2 py-1.5 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50';

interface Change {
  readonly type: string;
  readonly record: DocumentRecord;
}

/** The papers of the workshop changed last: each type is asked, one that fails is left out. */
function useRecentPapers(
  types: readonly string[],
): readonly Change[] | undefined {
  const api = useApiClient();
  const wanted = types.join(',');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    readonly wanted: string;
    readonly items: readonly Change[];
  }>();
  const scopes = useMemo(
    () => (wanted ? wanted.split(',').map((type) => `documents/${type}`) : []),
    [wanted],
  );
  useDataChange(scopes, () => setAttempt((count) => count + 1));
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    void Promise.allSettled(
      wanted.split(',').map(async (type) => {
        const { data } = await api.request<{
          data: { items: DocumentRecord[] };
        }>({
          path: `documents/${type}/records`,
          query: { sort: '-updatedAt', limit: String(RECENT) },
          signal: controller.signal,
        });
        return data.items.map((record): Change => ({ type, record }));
      }),
    ).then((answers) => {
      if (controller.signal.aborted) return;
      setResult({
        wanted,
        items: answers
          .flatMap((answer) =>
            answer.status === 'fulfilled' ? answer.value : [],
          )
          .sort((a, b) =>
            textOf(b.record.updatedAt).localeCompare(
              textOf(a.record.updatedAt),
            ),
          )
          .slice(0, RECENT),
      });
    });
    return () => controller.abort();
  }, [api, wanted, attempt]);
  return result?.wanted === wanted ? result.items : undefined;
}

function Chip({ change }: { readonly change: Change }): ReactElement | null {
  const { type, record } = change;
  const status = textOf(record.status) || 'draft';
  if (type === WORK_ORDER_KEY)
    return (
      <WorkOrderChip id={textOf(record.id)} status={status as DocumentStatus} />
    );
  if (type === JOB_CARD_KEY)
    return <WorkChip status={textOf(record.workStatus)} />;
  return <PaperChip status={status} />;
}

interface Line {
  readonly key: string;
  readonly count: number;
  readonly to: string;
  readonly tone: Tone;
  readonly note?: string;
}

/**
 * The overview of Sản xuất: the flow from an order to the finished goods, what waits on a person, the papers changed last. No
 * figure of money: the shop floor opens this page.
 */
export function ManufacturingHome(): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const links = useCatalogLinks('manufacturing');
  const { loading } = useRouteAccess();
  const item = useSubsystemMenu()('manufacturing');
  const types = Object.keys(TYPES).filter((type) =>
    links.opens(TYPES[type].route),
  );
  const recent = useRecentPapers(types);
  const home = useListData<{ data: HomeData }>('manufacturing/home', {
    scopes: [
      WORK_ORDER_KEY,
      JOB_CARD_KEY,
      TRANSFER_KEY,
      ENTRY_KEY,
      CONSUMPTION_KEY,
    ].map((type) => `documents/${type}`),
    remember: true,
  });
  const data = home.data?.data;
  const word = (key: string, values: Record<string, unknown> = {}): string =>
    t(`manufacturingScreens.home.${key}`, values);

  const lines: Line[] = [];
  if (data?.late?.count)
    lines.push({
      key: 'late',
      count: data.late.count,
      to: `${TYPES[WORK_ORDER_KEY].path}?tab=late`,
      tone: 'rose',
      note: word('lateNote', {
        number: data.late.number ?? '',
        days: data.late.days,
      }),
    });
  if (data?.notStarted?.count)
    lines.push({
      key: 'notStarted',
      count: data.notStarted.count,
      to: `${TYPES[WORK_ORDER_KEY].path}?${new URLSearchParams({
        filter: JSON.stringify([
          { field: 'status', op: 'in', value: ['approved'] },
        ]),
      }).toString()}`,
      tone: 'blue',
      ...(data.notStarted.earliest
        ? {
            note: word('notStartedNote', {
              date: dayText(data.notStarted.earliest, language),
            }),
          }
        : {}),
    });
  if (data?.pausedCards?.count)
    lines.push({
      key: 'pausedCards',
      count: data.pausedCards.count,
      to: `${TYPES[JOB_CARD_KEY].path}?tab=open`,
      tone: 'amber',
    });
  for (const [key, type] of [
    ['transfer', TRANSFER_KEY],
    ['entry', ENTRY_KEY],
    ['consumption', CONSUMPTION_KEY],
  ] as const)
    if (data?.drafts?.[key])
      lines.push({
        key: `draft.${key}`,
        count: data.drafts[key],
        to: `${TYPES[type].path}?tab=draft`,
        tone: 'violet',
        note: word('draftNote'),
      });

  const attention = home.error ? null : (
    <section
      aria-label={t('catalogList.home.attention')}
      aria-busy={!data}
      data-slot='module-home-attention'
      className={cn(CARD, 'gap-1')}
    >
      <h2 className='px-2 text-sm font-semibold'>
        {t('catalogList.home.attention')}
      </h2>
      {!data ? (
        <div className='flex flex-col gap-2 px-2'>
          <Skeleton className='h-9 w-full' />
          <Skeleton className='h-9 w-full' />
        </div>
      ) : lines.length === 0 ? (
        <p className='px-2 py-1 text-sm text-muted-foreground'>
          {t('catalogList.home.attentionNone')}
        </p>
      ) : (
        <ul className='flex flex-col divide-y'>
          {lines.map((line) => (
            <li key={line.key}>
              <Link to={line.to} data-attention={line.key} className={ROW}>
                <span
                  className={cn(
                    'flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg px-1.5 text-sm font-bold tabular-nums',
                    TONE_CLASSES[line.tone].soft,
                  )}
                >
                  {line.count}
                </span>
                <span className='min-w-0 flex-1'>
                  <span className='block'>{word(line.key)}</span>
                  {line.note ? (
                    <span className='block text-xs break-words text-muted-foreground'>
                      {line.note}
                    </span>
                  ) : null}
                </span>
                <ChevronRight
                  aria-hidden
                  className='size-4 shrink-0 text-muted-foreground'
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  const recentBlock = types.length ? (
    <section
      aria-label={t('catalogs.home.recent')}
      data-slot='catalog-home-recent'
      data-home-recent
      className={cn(CARD, 'gap-1')}
    >
      <h2 className='px-2 text-sm font-semibold'>
        {t('catalogs.home.recent')}
      </h2>
      {!recent ? (
        <div className='flex flex-col gap-2 px-2' aria-busy='true'>
          <Skeleton className='h-9 w-full' />
          <Skeleton className='h-9 w-full' />
        </div>
      ) : recent.length === 0 ? (
        <p className='px-2 py-1 text-sm text-muted-foreground'>
          {word('noDocuments')}
        </p>
      ) : (
        <ul className='flex flex-col divide-y'>
          {recent.map((change) => {
            const { type, record } = change;
            const at = textOf(record.updatedAt);
            return (
              <li key={`${type}-${record.id}`}>
                <Link
                  to={`${TYPES[type].path}/${encodeURIComponent(record.id)}`}
                  className={ROW}
                >
                  <IconTile icon={TYPES[type].icon} tone='amber' size={24} />
                  <span className='flex min-w-0 flex-1 flex-col'>
                    <span className='font-semibold tabular-nums'>
                      {textOf(record.number) || record.id}
                    </span>
                    <span className='text-xs break-words text-muted-foreground'>
                      {word(`kinds.${type}`, {
                        item: itemsLabel(record.itemName, t),
                      }).trim()}
                    </span>
                    <time
                      dateTime={at}
                      title={momentText(at)}
                      className='text-xs text-muted-foreground'
                    >
                      {relativeTime(at, language)}
                    </time>
                  </span>
                  <Chip change={change} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  ) : null;

  const title = t('catalogs.modules.manufacturing.title');
  return (
    <PageContainer>
      <PageHeader
        title={title}
        description={t('catalogs.modules.manufacturing.description')}
        icon={Factory}
        tone='amber'
      />
      {!item && !loading ? (
        <EmptyState
          icon={Factory}
          tone='amber'
          title={t('catalogs.home.noAccess', { module: title })}
          description={t('catalogs.home.noAccessText')}
        />
      ) : (
        <Overview
          module='manufacturing'
          attention={attention}
          recent={recentBlock}
        />
      )}
    </PageContainer>
  );
}
