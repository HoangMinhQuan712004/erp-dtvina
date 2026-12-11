import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  BookOpenText,
  Banknote,
  ChevronRight,
  FilePlus2,
  Scale,
  SearchIcon,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { InvoiceStatusBadge } from '#components/accounting-document/payment-status';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { useDataChange } from '#hooks/use-data-changes';
import { relativeTime } from '#extensions/nocobase-inbox/model';
import { matchesSearch } from '#lib/search-text';
import {
  DOCUMENT_STATUSES,
  type DocumentStatus,
} from '#components/document-status';

import { CATALOG_CONFIGS } from '../../catalogs/config.js';
import { textOf } from '../../catalogs/form-model.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import {
  ModuleAttention,
  ModuleQuickActions,
} from '../../catalogs/module-home.js';
import type { CatalogModule } from '../../catalogs/modules.js';
import { INVOICE_KINDS } from '../invoices/kinds.js';
import { REPORT_ENTRIES, REPORT_GROUPS } from '../reports/entries.js';
import { AccountingStats } from './stats.js';
import { useRoutePaths } from './use-route-paths.js';

/**
 * The home of the Kế toán module (docs/design/accounting-ui.md 9): the figures of the books, then the documents, the tools,
 * the reports (under their headings, with a box that finds one by name) and the catalogs, and, beside them, what changed last.
 * Every card shows only when the viewer may open the page it leads to, and a screen that is not in `client/routes.ts` yet
 * (payments, reconciliation, opening balances) has no card: the cards are found by route name, not imported.
 */

const RECENT = 6;
const ROW =
  'flex min-h-11 min-w-0 items-center gap-3 rounded-lg px-2 py-1.5 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50';

interface Card {
  readonly route: string;
  readonly icon: LucideIcon;
  readonly title: string;
  readonly description: string;
}

/** The documents, in the order people reach for them. Payment is another session's screen: found by its route name. */
const DOCUMENTS: readonly (Card & { readonly type: string })[] = [
  {
    route: 'salesInvoices',
    type: 'salesInvoice',
    icon: INVOICE_KINDS.sales.icon,
    title: 'accountingInvoice.sales.title',
    description: 'accountingInvoice.sales.description',
  },
  {
    route: 'purchaseInvoices',
    type: 'purchaseInvoice',
    icon: INVOICE_KINDS.purchase.icon,
    title: 'accountingInvoice.purchase.title',
    description: 'accountingInvoice.purchase.description',
  },
  {
    route: 'accountingPaymentEntries',
    type: 'paymentEntry',
    icon: Banknote,
    title: 'accountingReports.home.cards.payment.title',
    description: 'accountingReports.home.cards.payment.description',
  },
  {
    route: 'accountingJournalEntries',
    type: 'journalEntry',
    icon: BookOpenText,
    title: 'accountingDocument.journal.title',
    description: 'accountingDocument.journal.description',
  },
];

/** The tools that work on the books and are not a document of their own. */
const TOOLS: readonly Card[] = [
  {
    route: 'accountingReconciliation',
    icon: Scale,
    title: 'accountingReports.home.cards.reconciliation.title',
    description: 'accountingReports.home.cards.reconciliation.description',
  },
  {
    route: 'accountingOpeningInvoices',
    icon: FilePlus2,
    title: 'accountingReports.home.cards.opening.title',
    description: 'accountingReports.home.cards.opening.description',
  },
];

function Heading({ children }: { readonly children: string }): ReactElement {
  return (
    <h2 className='px-2 text-xs font-medium text-muted-foreground uppercase'>
      {children}
    </h2>
  );
}

function CardRow({
  to,
  icon,
  title,
  description,
  module,
}: {
  readonly to: string;
  readonly icon: LucideIcon;
  readonly title: string;
  readonly description: string;
  readonly module: CatalogModule;
}): ReactElement {
  return (
    <li>
      <Link to={to} className={ROW}>
        <IconTile icon={icon} tone={module.tone} size={24} />
        <span className='flex min-w-0 flex-1 flex-col'>
          <span className='truncate font-medium'>{title}</span>
          <span
            className='text-xs text-muted-foreground sm:truncate'
            title={description}
          >
            {description}
          </span>
        </span>
        <ChevronRight
          aria-hidden
          className='size-4 shrink-0 text-muted-foreground'
        />
      </Link>
    </li>
  );
}

interface Change {
  readonly type: string;
  readonly record: Readonly<Record<string, unknown>> & { readonly id: string };
}

/** The documents changed last across the types the viewer may open: each type is asked, the newest few are kept. */
function useRecentVouchers(types: readonly string[]) {
  const api = useApiClient();
  const wanted = types.join(',');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    readonly wanted: string;
    readonly items?: readonly Change[];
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
          data: { items: Change['record'][] };
        }>({
          path: `documents/${type}/records`,
          query: { sort: '-updatedAt', limit: String(RECENT) },
          signal: controller.signal,
        });
        return data.items.map((record) => ({ type, record }));
      }),
    ).then((answers) => {
      if (controller.signal.aborted) return;
      // A type the viewer may not read is left out; any other failure fails the block.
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

function Recent({
  types,
  module,
}: {
  readonly types: readonly string[];
  readonly module: CatalogModule;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const links = useCatalogLinks(module.key);
  const recent = useRecentVouchers(types);
  const icons: Record<string, LucideIcon> = {
    salesInvoice: INVOICE_KINDS.sales.icon,
    purchaseInvoice: INVOICE_KINDS.purchase.icon,
    journalEntry: BookOpenText,
    paymentEntry: Banknote,
  };
  return (
    <section
      aria-label={t('accountingReports.home.recent')}
      data-slot='catalog-home-recent'
      className='flex min-w-0 flex-col gap-1'
    >
      <Heading>{t('accountingReports.home.recent')}</Heading>
      {recent.failed ? (
        <div
          role='alert'
          className='flex flex-wrap items-center gap-2 px-2 text-sm text-muted-foreground'
        >
          {t('accountingReports.home.failed')}
          <Button
            variant='link'
            size='sm'
            className='pointer-coarse:min-h-11'
            onClick={recent.retry}
          >
            {t('accountingReports.states.retry')}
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
          {t('accountingReports.home.noChanges')}
        </p>
      ) : (
        <ul className='flex flex-col'>
          {recent.items.map(({ type, record }) => {
            const path = links.recordPath(type, record.id);
            const at = textOf(record.updatedAt);
            const status = record.status;
            const isInvoice =
              type === 'salesInvoice' || type === 'purchaseInvoice';
            const body = (
              <>
                <IconTile
                  icon={icons[type] ?? BookOpenText}
                  tone={module.tone}
                  size={24}
                />
                <span className='flex min-w-0 flex-1 flex-col gap-0.5'>
                  <span
                    className='truncate font-medium'
                    title={textOf(record.number)}
                  >
                    {textOf(record.number) || record.id}
                  </span>
                  <span className='flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground'>
                    {isInvoice ? (
                      <InvoiceStatusBadge record={record} size='sm' />
                    ) : DOCUMENT_STATUSES.includes(status as DocumentStatus) ? (
                      <StatusBadge status={status as DocumentStatus} size='sm'>
                        {t(`docs.statuses.${status as DocumentStatus}`)}
                      </StatusBadge>
                    ) : null}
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
              <li key={`${type}-${record.id}`}>
                {path ? (
                  <Link to={path} className={ROW}>
                    {body}
                  </Link>
                ) : (
                  <div className={cn(ROW, 'hover:bg-transparent')}>{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function AccountingHome({
  module,
}: {
  readonly module: CatalogModule;
}): ReactElement {
  const { t } = useTranslation();
  const links = useCatalogLinks(module.key);
  const [search, setSearch] = useState('');
  const names = useMemo(
    () => [
      ...DOCUMENTS.map((card) => card.route),
      ...TOOLS.map((card) => card.route),
    ],
    [],
  );
  const paths = useRoutePaths(names);
  const documents = DOCUMENTS.flatMap((card) => {
    const to = paths.get(card.route);
    return to ? [{ ...card, to }] : [];
  });
  const tools = TOOLS.flatMap((card) => {
    const to = paths.get(card.route);
    return to ? [{ ...card, to }] : [];
  });
  const reports = REPORT_ENTRIES.filter((entry) => links.opens(entry.route));
  const found = reports.filter((entry) =>
    matchesSearch(
      `${t(`accountingReports.${entry.key}.title`)} ${t(`accountingReports.${entry.key}.description`)}`,
      search,
    ),
  );
  const groups = module.groups.flatMap((group) => {
    const rows = group.places.flatMap((place) => {
      const path =
        CATALOG_CONFIGS[place.key] && links.opens(place.name)
          ? links.listPath(place.key)
          : undefined;
      return path ? [{ place, path }] : [];
    });
    return rows.length ? [{ group, rows }] : [];
  });
  const recentTypes = documents.map((card) => card.type);
  const title = t(`catalogs.modules.${module.key}.title`);
  const header = (
    <PageHeader
      title={title}
      description={t(`catalogs.modules.${module.key}.description`)}
      icon={module.icon}
      tone={module.tone}
    />
  );
  if (!groups.length && !documents.length && !reports.length && !tools.length)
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
  return (
    <PageContainer>
      {header}
      <div className='@container flex min-w-0 flex-col gap-6'>
        <ModuleQuickActions module={module.key} />
        <AccountingStats />
        <div className='grid min-w-0 gap-6 @[680px]:grid-cols-[minmax(0,1fr)_320px] @[1100px]:grid-cols-[minmax(0,1fr)_360px]'>
          <div className='flex min-w-0 flex-col gap-6'>
            <ModuleAttention module={module.key} />
            <section
              aria-label={t('accountingReports.home.main')}
              data-slot='catalog-home-catalogs'
              className='flex min-w-0 flex-col gap-5'
            >
              {documents.length ? (
                <div
                  data-slot='home-documents'
                  className='flex min-w-0 flex-col gap-1'
                >
                  <Heading>{t('catalogs.groups.accountingDocuments')}</Heading>
                  <ul className='grid grid-cols-1 gap-x-4 @[560px]:grid-cols-2'>
                    {documents.map((card) => (
                      <CardRow
                        key={card.route}
                        to={card.to}
                        icon={card.icon}
                        title={t(card.title)}
                        description={t(card.description)}
                        module={module}
                      />
                    ))}
                  </ul>
                </div>
              ) : null}
              {tools.length ? (
                <div
                  data-slot='home-tools'
                  className='flex min-w-0 flex-col gap-1'
                >
                  <Heading>{t('accountingReports.home.tools')}</Heading>
                  <ul className='grid grid-cols-1 gap-x-4 @[560px]:grid-cols-2'>
                    {tools.map((card) => (
                      <CardRow
                        key={card.route}
                        to={card.to}
                        icon={card.icon}
                        title={t(card.title)}
                        description={t(card.description)}
                        module={module}
                      />
                    ))}
                  </ul>
                </div>
              ) : null}
              {reports.length ? (
                <div
                  data-slot='catalog-home-reports'
                  className='flex min-w-0 flex-col gap-3'
                >
                  <div className='flex flex-wrap items-center justify-between gap-2'>
                    <Heading>{t('accountingReports.menu')}</Heading>
                    <div className='relative w-full sm:w-64'>
                      <SearchIcon
                        aria-hidden
                        className='pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground'
                      />
                      <Input
                        type='search'
                        value={search}
                        aria-label={t('accountingReports.home.searchReports')}
                        placeholder={t('accountingReports.home.searchReports')}
                        className='pl-8'
                        onChange={(event) => setSearch(event.target.value)}
                      />
                    </div>
                  </div>
                  {found.length === 0 ? (
                    <p
                      role='status'
                      className='px-2 py-2 text-sm text-muted-foreground'
                    >
                      {t('accountingReports.home.noReport', {
                        search: search.trim(),
                      })}
                    </p>
                  ) : (
                    REPORT_GROUPS.map((group) => {
                      const rows = found.filter(
                        (entry) => entry.group === group,
                      );
                      return rows.length ? (
                        <div
                          key={group}
                          data-group={group}
                          className='flex min-w-0 flex-col gap-1'
                        >
                          <h3 className='px-2 text-sm font-medium'>
                            {t(`accountingReports.home.groups.${group}`)}
                          </h3>
                          <ul className='grid grid-cols-1 gap-x-4 @[560px]:grid-cols-2'>
                            {rows.map((entry) => (
                              <CardRow
                                key={entry.route}
                                to={entry.path}
                                icon={entry.icon}
                                title={t(
                                  `accountingReports.${entry.key}.title`,
                                )}
                                description={t(
                                  `accountingReports.${entry.key}.description`,
                                )}
                                module={module}
                              />
                            ))}
                          </ul>
                        </div>
                      ) : null;
                    })
                  )}
                </div>
              ) : null}
              {groups.map(({ group, rows }) => (
                <div key={group.name} className='flex min-w-0 flex-col gap-1'>
                  <Heading>{t(group.title)}</Heading>
                  <ul className='grid grid-cols-1 gap-x-4 @[560px]:grid-cols-2'>
                    {rows.map(({ place, path }) => (
                      <CardRow
                        key={place.name}
                        to={path}
                        icon={CATALOG_CONFIGS[place.key]!.icon}
                        title={t(`catalogs.${place.key}.title`)}
                        description={t(`catalogs.${place.key}.description`)}
                        module={module}
                      />
                    ))}
                  </ul>
                </div>
              ))}
            </section>
          </div>
          {recentTypes.length ? (
            <Recent types={recentTypes} module={module} />
          ) : null}
        </div>
      </div>
    </PageContainer>
  );
}
