import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenText } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { Link, Navigate, useMatch, useOutlet } from 'react-router';
import { cn } from 'cn';

import type { DocumentRecord } from '#components/document-list';
import { EmptyState } from '#components/empty-state';
import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useDataChange } from '#hooks/use-data-changes';
import { recall, remember } from '#lib/remembered-answers';
import { relativeTime } from '#extensions/nocobase-inbox/model';

import {
  CATALOG_CONFIGS,
  type CatalogKey,
  type CatalogModuleKey,
} from './config.js';
import { textOf } from './form-model.js';
import { AccountingHome } from '../accounting/home/index.js';
import { StockBoard } from '../stock/board.js';
import { StockHome } from '../stock/reports/home-page.js';
import { PurchasingBoard } from '../purchasing/board.js';
import { useFeatureOff } from '#lib/features';
import { PurchasingHome } from '../purchasing/home.js';
import { SalesBoard } from '../sales/board.js';
import { SalesHome } from '../sales/home.js';
import { ManufacturingBoard } from '../manufacturing/board.js';
import { ManufacturingHome } from '../manufacturing/home.js';
import { INVOICE_KINDS } from '../accounting/invoices/kinds.js';
import {
  PAYMENT_ICON,
  PAYMENT_ROUTE_NAME,
  PAYMENT_TYPE,
} from '../accounting/payments/kinds.js';
import { useRouteAccess } from '../../routing/route-context.js';
import { useHomeAway, useSubsystemMenu } from '../subsystem-home/menu.js';
import { Overview } from '../subsystem-home/overview.js';
import { useCatalogLinks } from './links.js';
import { CARD, ModuleAttention } from './module-home.js';
import {
  catalogModule,
  type CatalogModule,
  type CatalogPlace,
} from './modules.js';
import { momentText } from '#lib/day-text';

const RECENT = 6;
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
  const kept = recall<readonly Change[]>(api, `recent:${wanted}`);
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
      const items = broken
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
            .slice(0, RECENT);
      remember(api, `recent:${wanted}`, items);
      setResult({ wanted, items });
    });
    return () => controller.abort();
  }, [api, wanted, attempt]);
  const current = result?.wanted === wanted ? result : undefined;
  return {
    // Until this visit's answer arrives, the one of the last visit.
    items: current ? current.items : kept,
    failed: current !== undefined && current.items === undefined,
    retry: () => {
      setResult(undefined);
      setAttempt((count) => count + 1);
    },
  };
}

const ROW =
  'flex min-h-12 min-w-0 items-center gap-3 rounded-lg px-2 py-1 text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50';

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
  if (!groups.length && !documents.length)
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
      <Overview
        module={module.key}
        attention={<ModuleAttention module={module.key} />}
        recent={
          <section
            aria-label={t('catalogs.home.recent')}
            data-slot='catalog-home-recent'
            data-home-recent
            className={cn(CARD, 'gap-1')}
          >
            <h2 className='px-2 text-sm font-semibold'>
              {t('catalogs.home.recent')}
            </h2>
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
                          <time dateTime={at} title={momentText(at)}>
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
        }
      />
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
  const short = useFeatureOff('fullEntry');
  const { t } = useTranslation();
  const { loading } = useRouteAccess();
  const menu = useSubsystemMenu();
  const away = useHomeAway(module);
  if (!atHome) return <>{child}</>;
  if (away) return <Navigate to={away} replace />;
  // Someone whose roles open nothing of the module is told so, never shown an overview that cannot fill.
  if (
    (module === 'stock' ||
      module === 'purchasing' ||
      module === 'sales' ||
      module === 'manufacturing') &&
    !loading &&
    !menu(module)
  ) {
    const { icon, tone } = catalogModule(module);
    const title = t(`catalogs.modules.${module}.title`);
    return (
      <PageContainer>
        <PageHeader
          title={title}
          description={t(`catalogs.modules.${module}.description`)}
          icon={icon}
          tone={tone}
        />
        <EmptyState
          icon={icon}
          tone={tone}
          title={t('catalogs.home.noAccess', { module: title })}
          description={t('catalogs.home.noAccessText')}
        />
      </PageContainer>
    );
  }
  // The Kế toán module has a home of its own (figures of the books, documents, tools, reports): `accounting/home`.
  if (module === 'stock')
    return short ? (
      <StockBoard />
    ) : (
      <StockHome module={catalogModule(module)} />
    );
  if (module === 'purchasing')
    return short ? <PurchasingBoard /> : <PurchasingHome />;
  if (module === 'sales') return short ? <SalesBoard /> : <SalesHome />;
  if (module === 'manufacturing')
    return short ? <ManufacturingBoard /> : <ManufacturingHome />;
  return module === 'accounting' ? (
    <AccountingHome module={catalogModule(module)} />
  ) : (
    <Home module={catalogModule(module)} />
  );
}
