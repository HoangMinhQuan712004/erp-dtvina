import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenText, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Link, useMatch, useOutlet } from 'react-router';
import { cn } from 'cn';

import type { DocumentRecord } from '#components/document-list';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { StatStrip, StatTile } from '#components/stat-tile';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#components/ui/tooltip';
import { useDataChange } from '#hooks/use-data-changes';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import {
  CATALOG_CONFIGS,
  type CatalogKey,
  type CatalogModuleKey,
} from './config.js';
import { textOf } from './form-model.js';
import { AccountingHome } from '../accounting/home/index.js';
import { PayableDueTile } from '../accounting/home/stats.js';
import { INVOICE_KINDS } from '../accounting/invoices/kinds.js';
import {
  PAYMENT_ICON,
  PAYMENT_ROUTE_NAME,
  PAYMENT_TYPE,
} from '../accounting/payments/kinds.js';
import { REPORT_ENTRIES } from '../accounting/reports/entries.js';
import { useCatalogLinks } from './links.js';
import { ModuleAttention, ModuleQuickActions } from './module-home.js';
import {
  catalogModule,
  type CatalogModule,
  type CatalogPlace,
  type CatalogStat,
} from './modules.js';

const RECENT = 6;
/** The server stops counting here and says "capped". */
type Count = { readonly total: number; readonly capped: boolean };

interface CountAnswer {
  readonly data: { readonly total?: number; readonly totalCapped?: boolean };
}

function countOf(answer: CountAnswer | undefined): Count | undefined {
  return answer?.data.total === undefined
    ? undefined
    : { total: answer.data.total, capped: answer.data.totalCapped === true };
}

function countPath(key: CatalogKey, extra?: CatalogStat['hint']): string {
  const month = new Date();
  const monthStart = new Date(
    month.getFullYear(),
    month.getMonth(),
    1,
  ).toISOString();
  return buildListPath(`documents/${key}/records`, {
    filter: JSON.stringify([
      { field: 'active', op: 'eq', value: true },
      ...(extra
        ? [
            {
              field: extra.field,
              op: extra.op,
              value: extra.value === 'monthStart' ? monthStart : extra.value,
            },
          ]
        : []),
    ]),
    limit: 1,
    count: 'true',
  });
}

/** One figure: the records in use of a catalog, as a link to its list. Left out when the viewer may not read them. */
function Stat({
  stat,
  module,
  to,
}: {
  readonly stat: CatalogStat;
  readonly module: CatalogModule;
  readonly to: string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const config = CATALOG_CONFIGS[stat.key]!;
  const scopes = useMemo(() => [`documents/${stat.key}`], [stat.key]);
  const total = useListData<CountAnswer>(countPath(stat.key), { scopes });
  const extra = useListData<CountAnswer>(
    stat.hint ? countPath(stat.key, stat.hint) : '',
    { active: Boolean(stat.hint), scopes },
  );
  if ((total.error as { status?: number } | undefined)?.status === 403)
    return null;
  const format = (count: Count) =>
    `${new Intl.NumberFormat(i18n.language).format(count.total)}${count.capped ? '+' : ''}`;
  const count = countOf(total.data);
  const added = countOf(extra.data);
  return (
    <Link
      to={to}
      data-stat={stat.key}
      className='group/stat-link flex min-w-0 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:flex-1'
    >
      <StatTile
        icon={config.icon}
        tone={module.tone}
        label={t(`catalogs.${stat.key}.title`)}
        value={
          count ? (
            format(count)
          ) : total.error ? (
            <Tooltip>
              <TooltipTrigger render={<span />}>
                —<span className='sr-only'>{t('catalogs.home.failed')}</span>
              </TooltipTrigger>
              <TooltipContent>{t('catalogs.home.failed')}</TooltipContent>
            </Tooltip>
          ) : (
            <Skeleton className='my-1 h-6 w-16' />
          )
        }
        hint={
          stat.hint && added?.total
            ? t(stat.hint.label, { count: added.total, value: format(added) })
            : undefined
        }
        className='flex-1 group-hover/stat-link:bg-hover'
      />
    </Link>
  );
}

interface Change {
  readonly key: CatalogKey;
  readonly record: DocumentRecord;
  readonly person?: string;
}

/** The records changed last across the module's readable catalogs: each type is asked, the newest six are kept. */
function useRecentChanges(keys: readonly CatalogKey[]) {
  const api = useApiClient();
  const wanted = keys.join(',');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    readonly wanted: string;
    readonly items?: readonly Change[];
  }>();
  const scopes = useMemo(
    () => wanted.split(',').map((key) => `documents/${key}`),
    [wanted],
  );
  useDataChange(scopes, () => setAttempt((count) => count + 1));
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    void Promise.allSettled(
      (wanted.split(',') as CatalogKey[]).map(async (key) => {
        const { data } = await api.request<{
          data: {
            items: DocumentRecord[];
            refs?: { users?: Record<string, string> };
          };
        }>({
          path: `documents/${key}/records`,
          query: { sort: '-updatedAt', limit: String(RECENT) },
          signal: controller.signal,
        });
        return data.items.map((record) => ({
          key,
          record,
          person: data.refs?.users?.[textOf(record.updatedById)],
        }));
      }),
    ).then((answers) => {
      if (controller.signal.aborted) return;
      // A catalog the viewer may not read is left out; any other failure fails the block.
      const broken = answers.some(
        (answer) =>
          answer.status === 'rejected' &&
          (answer.reason as { status?: number } | undefined)?.status !== 403,
      );
      setResult({
        wanted,
        items: broken
          ? undefined
          : answers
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
  const current = result?.wanted === wanted ? result : undefined;
  return {
    items: current?.items,
    failed: current !== undefined && current.items === undefined,
    retry: () => {
      setResult(undefined);
      setAttempt((count) => count + 1);
    },
  };
}

function Heading({ children }: { readonly children: string }): ReactElement {
  return (
    <h2 className='px-2 text-xs font-medium text-muted-foreground uppercase'>
      {children}
    </h2>
  );
}

const ROW =
  'flex min-h-11 min-w-0 items-center gap-3 rounded-lg px-2 py-1.5 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50';

function Home({ module }: { readonly module: CatalogModule }): ReactElement {
  const { t, i18n } = useTranslation();
  const links = useCatalogLinks(module.key);
  const pathOf = (place: CatalogPlace) =>
    CATALOG_CONFIGS[place.key] && links.opens(place.name)
      ? links.listPath(place.key)
      : undefined;
  const groups = module.groups.flatMap((group) => {
    const rows = group.places.flatMap((place) => {
      const path = pathOf(place);
      return path ? [{ place, path }] : [];
    });
    return rows.length ? [{ group, rows }] : [];
  });
  const open = new Map(
    groups.flatMap((group) =>
      group.rows.map((row) => [row.place.key, row.path] as const),
    ),
  );
  // The module's documents (docs/design/accounting-ui.md 4, 5): shown first, to whoever may open them.
  const documents = (
    [
      module.key === 'accounting'
        ? {
            route: 'accountingJournalEntries',
            type: 'journalEntry',
            key: 'accountingDocument.journal',
            icon: BookOpenText,
            heading: 'catalogs.groups.accountingDocuments',
          }
        : undefined,
      module.key === 'accounting'
        ? {
            route: PAYMENT_ROUTE_NAME,
            type: PAYMENT_TYPE,
            key: 'accountingPayment',
            icon: PAYMENT_ICON,
            heading: 'catalogs.groups.accountingDocuments',
          }
        : undefined,
      module.key === 'sales'
        ? {
            route: 'salesInvoices',
            type: 'salesInvoice',
            key: 'accountingInvoice.sales',
            icon: INVOICE_KINDS.sales.icon,
            heading: 'catalogs.groups.salesDocuments',
          }
        : undefined,
      module.key === 'purchasing'
        ? {
            route: 'purchaseInvoices',
            type: 'purchaseInvoice',
            key: 'accountingInvoice.purchase',
            icon: INVOICE_KINDS.purchase.icon,
            heading: 'catalogs.groups.purchasingDocuments',
          }
        : undefined,
    ] as const
  ).flatMap((entry) => {
    const path =
      entry && links.opens(entry.route)
        ? links.listPath(entry.type)
        : undefined;
    return entry && path ? [{ ...entry, path }] : [];
  });
  // The reports of the module (docs/design/accounting-ui.md 8, 9), to whoever may open each. The full home is U10's.
  const reports =
    module.key === 'accounting'
      ? REPORT_ENTRIES.filter((entry) => links.opens(entry.route))
      : [];
  const recent = useRecentChanges([...open.keys()]);
  const title = t(`catalogs.modules.${module.key}.title`);
  const header = (
    <PageHeader
      title={title}
      description={t(`catalogs.modules.${module.key}.description`)}
      icon={module.icon}
      tone={module.tone}
    />
  );
  if (!groups.length && !documents.length && !reports.length)
    return (
      <PageContainer>
        {header}
        <EmptyState
          icon={module.icon}
          tone={module.tone}
          title={t('catalogs.home.noAccess', { module: title })}
          description={t('catalogs.home.noAccessText')}
        />
      </PageContainer>
    );
  const stats = module.stats.filter((stat) => open.has(stat.key));
  return (
    <PageContainer>
      {header}
      <div className='@container flex min-w-0 flex-col gap-6'>
        <ModuleQuickActions module={module.key} />
        {stats.length ? (
          <StatStrip label={t('catalogs.home.stats')}>
            {stats.map((stat) => (
              <Stat
                key={stat.key}
                stat={stat}
                module={module}
                to={open.get(stat.key)!}
              />
            ))}
            {/* What is owed to suppliers and already due (docs/design/accounting-ui.md 9); alone in the book's rights. */}
            {module.key === 'purchasing' ? <PayableDueTile /> : null}
          </StatStrip>
        ) : null}
        <div className='grid min-w-0 gap-6 @[680px]:grid-cols-[minmax(0,1fr)_360px]'>
          <div className='flex min-w-0 flex-col gap-6'>
            <ModuleAttention module={module.key} />
            <section
              aria-label={t('catalogs.home.catalogs')}
              data-slot='catalog-home-catalogs'
              className='flex min-w-0 flex-col gap-4'
            >
              {documents.map((entry) => (
                <div key={entry.type} className='flex min-w-0 flex-col gap-1'>
                  <Heading>{t(entry.heading)}</Heading>
                  <ul className='flex flex-col'>
                    <li>
                      <Link to={entry.path} className={ROW}>
                        <IconTile
                          icon={entry.icon}
                          tone={module.tone}
                          size={24}
                        />
                        <span className='flex min-w-0 flex-1 flex-col'>
                          <span className='truncate font-medium'>
                            {t(`${entry.key}.title`)}
                          </span>
                          <span
                            className='text-xs text-muted-foreground sm:truncate'
                            title={t(`${entry.key}.description`)}
                          >
                            {t(`${entry.key}.description`)}
                          </span>
                        </span>
                        <ChevronRight
                          aria-hidden
                          className='size-4 shrink-0 text-muted-foreground'
                        />
                      </Link>
                    </li>
                  </ul>
                </div>
              ))}
              {reports.length ? (
                <div
                  data-slot='catalog-home-reports'
                  className='flex min-w-0 flex-col gap-1'
                >
                  <Heading>{t('accountingReports.menu')}</Heading>
                  <ul className='flex flex-col'>
                    {reports.map((entry) => (
                      <li key={entry.route}>
                        <Link to={entry.path} className={ROW}>
                          <IconTile
                            icon={entry.icon}
                            tone={module.tone}
                            size={24}
                          />
                          <span className='flex min-w-0 flex-1 flex-col'>
                            <span className='truncate font-medium'>
                              {t(`accountingReports.${entry.key}.title`)}
                            </span>
                            <span
                              className='text-xs text-muted-foreground sm:truncate'
                              title={t(
                                `accountingReports.${entry.key}.description`,
                              )}
                            >
                              {t(`accountingReports.${entry.key}.description`)}
                            </span>
                          </span>
                          <ChevronRight
                            aria-hidden
                            className='size-4 shrink-0 text-muted-foreground'
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {groups.map(({ group, rows }) => (
                <div key={group.name} className='flex min-w-0 flex-col gap-1'>
                  <Heading>{t(group.title)}</Heading>
                  <ul className='flex flex-col'>
                    {rows.map(({ place, path }) => (
                      <li key={place.name}>
                        <Link to={path} className={ROW}>
                          <IconTile
                            icon={CATALOG_CONFIGS[place.key]!.icon}
                            tone={module.tone}
                            size={24}
                          />
                          <span className='flex min-w-0 flex-1 flex-col'>
                            <span className='truncate font-medium'>
                              {t(`catalogs.${place.key}.title`)}
                            </span>
                            <span
                              className='text-xs text-muted-foreground sm:truncate'
                              title={t(`catalogs.${place.key}.description`)}
                            >
                              {t(`catalogs.${place.key}.description`)}
                            </span>
                          </span>
                          <ChevronRight
                            aria-hidden
                            className='size-4 shrink-0 text-muted-foreground'
                          />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          </div>
          <section
            aria-label={t('catalogs.home.recent')}
            data-slot='catalog-home-recent'
            className='flex min-w-0 flex-col gap-1'
          >
            <Heading>{t('catalogs.home.recent')}</Heading>
            {recent.failed ? (
              <div
                role='alert'
                className='flex flex-wrap items-center gap-2 px-2 text-sm text-muted-foreground'
              >
                {t('catalogs.home.failed')}
                <Button
                  variant='link'
                  size='sm'
                  className='pointer-coarse:min-h-11'
                  onClick={recent.retry}
                >
                  {t('catalogs.common.retry')}
                </Button>
              </div>
            ) : !recent.items ? (
              <div className='flex flex-col gap-2 px-2' aria-busy='true'>
                <Skeleton className='h-9 w-full' />
                <Skeleton className='h-9 w-full' />
                <Skeleton className='h-9 w-full' />
              </div>
            ) : recent.items.length === 0 ? (
              <p className='px-2 py-1 text-sm text-muted-foreground'>
                {t('catalogs.home.noChanges')}
              </p>
            ) : (
              <ul className='flex flex-col'>
                {recent.items.map(({ key, record, person }) => {
                  const path = links.recordPath(key, record.id);
                  const at = textOf(record.updatedAt);
                  const line = textOf(record.name);
                  const body = (
                    <>
                      <IconTile
                        icon={CATALOG_CONFIGS[key]!.icon}
                        tone={module.tone}
                        size={24}
                      />
                      <span className='flex min-w-0 flex-1 flex-col'>
                        <span className='truncate' title={line}>
                          {line}
                        </span>
                        <span className='truncate text-xs text-muted-foreground'>
                          {person ? `${person}, ` : null}
                          <time
                            dateTime={at}
                            title={new Date(at).toLocaleString(i18n.language)}
                          >
                            {relativeTime(at, i18n.language)}
                          </time>
                        </span>
                      </span>
                    </>
                  );
                  return (
                    <li key={`${key}-${record.id}`}>
                      {path ? (
                        <Link to={path} className={ROW}>
                          {body}
                        </Link>
                      ) : (
                        <div className={cn(ROW, 'hover:bg-transparent')}>
                          {body}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    </PageContainer>
  );
}

/** A module's route: its child page when one matches, else the module's home. */
export function CatalogModulePage({
  module,
}: {
  readonly module: CatalogModuleKey;
}): ReactElement {
  // The menu's groups have no page of their own, so they match the module's address too and the outlet is never
  // empty there: the address itself says whether this is the home.
  const atHome = useMatch(`/${module}`) !== null;
  const child = useOutlet();
  if (!atHome) return <>{child}</>;
  // The Kế toán module has a home of its own (figures of the books, documents, tools, reports): `accounting/home`.
  return module === 'accounting' ? (
    <AccountingHome module={catalogModule(module)} />
  ) : (
    <Home module={catalogModule(module)} />
  );
}
