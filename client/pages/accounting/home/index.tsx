import { useTranslation } from '@nocobase/i18n/client';
import { BookOpenText, Banknote, ChartColumn } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { EmptyState } from '#components/empty-state';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { buttonVariants } from '#components/ui/button';
import { ALL_REPORTS_ROUTE } from '#lib/module-map';

import { CATALOG_CONFIGS } from '../../catalogs/config.js';
import { useCatalogLinks } from '../../catalogs/links.js';
import { ModuleAttention } from '../../catalogs/module-home.js';
import type { CatalogModule } from '../../catalogs/modules.js';
import { INVOICE_KINDS } from '../invoices/kinds.js';
import { Overview } from '../../subsystem-home/overview.js';
import { RecentDocuments } from '../../subsystem-home/recent-documents.js';
import { REPORT_CATEGORIES } from '../../subsystem-home/report-categories.js';
import { useProcess } from '../../subsystem-home/use-process.js';
import { useRoutePaths } from './use-route-paths.js';

/**
 * The overview of Kế toán (docs/design/accounting-ui.md 9, dieu-huong-phan-he.md): the two flows, the counts that need a
 * person and the documents changed last. The pages themselves are in the column and its group panels. A screen that is not
 * in `client/routes.ts` yet is found by route name, so it leaves nothing behind.
 */

/** The documents whose changes are listed, in the order people reach for them. */
const DOCUMENTS = [
  { route: 'salesInvoices', type: 'salesInvoice' },
  { route: 'purchaseInvoices', type: 'purchaseInvoice' },
  { route: 'accountingPaymentEntries', type: 'paymentEntry' },
  { route: 'accountingJournalEntries', type: 'journalEntry' },
] as const;
const ICONS = {
  salesInvoice: INVOICE_KINDS.sales.icon,
  purchaseInvoice: INVOICE_KINDS.purchase.icon,
  paymentEntry: Banknote,
  journalEntry: BookOpenText,
};
const REPORTS = REPORT_CATEGORIES.flatMap(([, names]) => names);
/** Whoever may open only a tool or a report of the books still has an overview, not "no access". */
const OTHER_ROUTES = [
  'accountingReconciliation',
  'accountingOpeningInvoices',
  'accountingGeneralLedger',
  'accountingAgingReceivable',
  'accountingAgingPayable',
];

export function AccountingHome({
  module,
}: {
  readonly module: CatalogModule;
}): ReactElement {
  const { t } = useTranslation();
  const links = useCatalogLinks(module.key);
  const names = useMemo(
    () => [...DOCUMENTS.map((entry) => entry.route), ...OTHER_ROUTES],
    [],
  );
  const paths = useRoutePaths(names);
  const reportNames = useMemo(() => [ALL_REPORTS_ROUTE, ...REPORTS], []);
  const reports = useRoutePaths(reportNames);
  const lanes = useProcess('accounting');
  const catalogs = module.groups.some((group) =>
    group.places.some(
      (place) =>
        CATALOG_CONFIGS[place.key] &&
        links.opens(place.name) &&
        links.listPath(place.key),
    ),
  );
  const recentTypes = DOCUMENTS.flatMap((entry) =>
    paths.get(entry.route) ? [entry.type] : [],
  );
  const title = t(`catalogs.modules.${module.key}.title`);
  const header = (
    <PageHeader
      title={title}
      description={t(`catalogs.modules.${module.key}.description`)}
      icon={module.icon}
      tone={module.tone}
    />
  );
  // No flow, no document to count or list: someone who only reads reports is told where they are. "Cần chú ý" has
  // rows only for the documents of `recentTypes`, so it needs no check of its own.
  if (
    !lanes.length &&
    !recentTypes.length &&
    REPORTS.some((name) => reports.get(name))
  ) {
    const all = reports.get(ALL_REPORTS_ROUTE);
    return (
      <PageContainer>
        {header}
        <EmptyState
          icon={ChartColumn}
          tone={module.tone}
          title={t('moduleMap.reportsOnly.title')}
          description={t('moduleMap.reportsOnly.description')}
          action={
            all ? (
              <Link
                to={all}
                className={cn(buttonVariants(), 'pointer-coarse:min-h-11')}
              >
                {t('moduleMap.entries.allReports')}
              </Link>
            ) : undefined
          }
        />
      </PageContainer>
    );
  }
  if (!catalogs && !names.some((name) => paths.get(name)))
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
        module='accounting'
        attention={<ModuleAttention module={module.key} />}
        recent={
          recentTypes.length ? (
            <RecentDocuments
              types={recentTypes}
              tone={module.tone}
              icons={ICONS}
            />
          ) : null
        }
      />
    </PageContainer>
  );
}
