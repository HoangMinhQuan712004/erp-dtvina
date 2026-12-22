import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  FileSpreadsheetIcon,
  PencilLineIcon,
  PlusIcon,
  Settings2Icon,
} from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import type { ExcelType } from '#components/excel/model';
import {
  downloadImportTemplate,
  importFieldTitles,
} from '#components/excel/template';
import { IconTile } from '#components/icon-tile';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import {
  DOCUMENT_TYPE_ROUTES,
  resolveDocumentLinks,
  type DocumentLinks,
} from '#lib/document-links';
import { useFeatureOff } from '#lib/features';
import { useOriginState } from '#lib/return-origin';
import { cn } from 'cn';

import { useDocumentCan } from '../../routing/document-view-access.js';
import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';
import type { CatalogKey } from '../catalogs/config.js';
import { BankStep } from './setup-bank.js';
import { useCountText } from './setup-count.js';
import type { StepName } from './setup-guide.js';
import type { SetupStatus, SetupStep, SetupStepKey } from './use-setup.js';

/** The pages the steps open that are not a document type's own list. */
const OWN_ROUTES = [
  { type: 'openingInvoices', title: '', list: 'accountingOpeningInvoices' },
  { type: 'userCreate', title: '', list: 'settingsUserCreate' },
  { type: 'users', title: '', list: 'settingsUsers' },
  { type: 'company', title: '', list: 'accountingCompany' },
  { type: 'chart', title: '', list: 'accountingChartLoader' },
  { type: 'customerDebts', title: '', list: 'salesOpeningDebts' },
  { type: 'supplierDebts', title: '', list: 'purchasingOpeningDebts' },
  { type: 'bomCreate', title: '', list: 'manufacturingBomsNew' },
  { type: 'manufacturing', title: '', list: 'generalManufacturingSettings' },
];

type Way =
  | { readonly kind: 'excel'; readonly type: CatalogKey }
  | { readonly kind: 'add'; readonly type: CatalogKey }
  | {
      readonly kind: 'open';
      readonly key: OpenKey;
    };

type OpenKey =
  | 'openingInvoices'
  | 'openingJournal'
  | 'user'
  | 'openingStock'
  | 'customerDebts'
  | 'supplierDebts'
  | 'manufacturing'
  | 'bom'
  | 'asset';

const WAYS: Readonly<Record<SetupStepKey, readonly Way[]>> = {
  bank: [{ kind: 'add', type: 'bankAccount' }],
  customers: [
    { kind: 'excel', type: 'customer' },
    { kind: 'add', type: 'customer' },
  ],
  suppliers: [
    { kind: 'excel', type: 'supplier' },
    { kind: 'add', type: 'supplier' },
  ],
  stock: [
    { kind: 'excel', type: 'item' },
    { kind: 'add', type: 'item' },
    { kind: 'add', type: 'warehouse' },
  ],
  opening: [
    { kind: 'open', key: 'openingInvoices' },
    { kind: 'open', key: 'openingJournal' },
  ],
  users: [{ kind: 'open', key: 'user' }],
  openingStock: [{ kind: 'open', key: 'openingStock' }],
  openingDebts: [
    { kind: 'open', key: 'customerDebts' },
    { kind: 'open', key: 'supplierDebts' },
  ],
  boms: [
    { kind: 'open', key: 'bom' },
    { kind: 'open', key: 'manufacturing' },
  ],
  assets: [{ kind: 'open', key: 'asset' }],
};

/** Where a finished step's records are listed. */
const LISTS: Readonly<
  Record<SetupStepKey, readonly (readonly [type: string, label: string])[]>
> = {
  bank: [['bankAccount', 'viewList']],
  customers: [['customer', 'viewList']],
  suppliers: [['supplier', 'viewList']],
  stock: [
    ['item', 'viewItems'],
    ['warehouse', 'viewWarehouses'],
  ],
  opening: [['journalEntry', 'viewEntries']],
  users: [['users', 'viewList']],
  openingStock: [['stockReconciliation', 'viewList']],
  openingDebts: [
    ['salesInvoice', 'viewSales'],
    ['purchaseInvoice', 'viewPurchases'],
  ],
  boms: [['bom', 'viewList']],
  assets: [['asset', 'viewList']],
};

const TOUCH = 'pointer-coarse:h-11';

/** One step: what it is for, the ways to do it, and the two ways past it. */
export function SetupDetail({
  status,
  name,
  step,
  onAdd,
  onLater,
}: {
  readonly status: SetupStatus;
  readonly name: StepName;
  /** Undefined for the company. */
  readonly step: SetupStep | undefined;
  readonly onAdd: (type: CatalogKey) => void;
  readonly onLater: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const countText = useCountText();
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const links = useMemo(
    () =>
      resolveDocumentLinks(routes, denied, routeKey, [
        ...DOCUMENT_TYPE_ROUTES,
        ...OWN_ROUTES,
      ]),
    [routes, denied],
  );
  // What this person may import; asked once, remembered between steps.
  const types = useListData<{ data: readonly ExcelType[] }>('excel/types', {
    remember: true,
  }).data?.data;
  const importable = (type: string) =>
    Boolean(types?.some((item) => item.key === type && item.import));
  // Entered but not approved yet: the step stays open, and the way back to those papers is shown.
  const drafts =
    (step?.key === 'openingStock' || step?.key === 'boms') &&
    !step.done &&
    step.count > 0;
  const ways = step ? WAYS[step.key] : [];
  const withExcel = ways.some(
    (way) => way.kind === 'excel' && importable(way.type),
  );
  const origin = useOriginState(t('navigation.home'));

  return (
    <div
      data-slot='home-setup-detail'
      className='@container flex min-w-0 flex-col px-4 py-4 md:px-7 md:py-6'
    >
      <h3 className='font-heading text-14 font-semibold'>
        {t(`homeSetup.steps.${name}.title`)}
      </h3>
      <p className='mt-0.5 max-w-prose text-sm text-muted-foreground'>
        {t(`homeSetup.steps.${name}.text`)}
      </p>
      {step && (step.done || drafts) ? (
        <div className='mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm'>
          <p className='font-medium'>
            {t(step.done ? 'homeSetup.have' : 'homeSetup.drafts', {
              what: countText(step),
            })}
          </p>
          {LISTS[step.key].map(([type, label]) => {
            const to = links.listPath(type);
            return to ? (
              <Link
                key={type}
                to={to}
                state={origin}
                className='inline-flex items-center font-medium text-primary underline-offset-4 hover:underline pointer-coarse:min-h-[44px]'
              >
                {t(`homeSetup.guide.${label}`)}
              </Link>
            ) : null;
          })}
        </div>
      ) : null}
      {step?.key === 'bank' ? (
        <BankStep onAdd={() => onAdd('bankAccount')} />
      ) : step ? (
        <div
          className={cn(
            'my-4 grid gap-3 @min-[28rem]:grid-cols-2',
            // Three ways: in one row where they fit, else the third takes the row under the two.
            ways.length > 2 &&
              '@min-[28rem]:[&>*:nth-child(3)]:col-span-2 @min-[42rem]:grid-cols-3 @min-[42rem]:[&>*:nth-child(3)]:col-span-1',
          )}
        >
          {ways.map((way) =>
            way.kind === 'excel' ? (
              importable(way.type) ? (
                <ExcelWay key={`excel-${way.type}`} type={way.type} />
              ) : null
            ) : way.kind === 'add' ? (
              <AddWay
                key={way.type}
                type={way.type}
                primary={!withExcel}
                onAdd={onAdd}
              />
            ) : (
              <OpenWay key={way.key} way={way.key} links={links} />
            ),
          )}
        </div>
      ) : (
        <Company
          status={status}
          links={{
            company: links.listPath('company'),
            chart: links.listPath('chart'),
            year: links.listPath('fiscalYear'),
          }}
        />
      )}
      <div className='mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-3'>
        <Button
          variant='ghost'
          className={cn('ml-auto', TOUCH)}
          onClick={onLater}
        >
          {t('homeSetup.guide.later')}
        </Button>
      </div>
    </div>
  );
}

function WayCard({
  icon,
  tone,
  title,
  text,
  primary = false,
  children,
}: {
  readonly icon: typeof PlusIcon;
  readonly tone: 'green' | 'blue';
  readonly title: string;
  readonly text: string;
  /** The way recommended: its card is outlined in the primary colour. */
  readonly primary?: boolean;
  readonly children: ReactElement | readonly ReactElement[] | null;
}): ReactElement {
  return (
    <div
      data-slot='home-setup-way'
      className={cn(
        'flex flex-col items-start rounded-lg border p-4',
        primary ? 'border-primary' : 'border-border',
      )}
    >
      <IconTile icon={icon} tone={tone} />
      <h4 className='mt-2.5 text-sm font-semibold'>{title}</h4>
      <p className='mt-0.5 mb-3 text-[0.8125rem] text-muted-foreground'>
        {text}
      </p>
      <div className='mt-auto flex flex-wrap gap-2'>{children}</div>
    </div>
  );
}

/** The existing import page of one catalog, and its template at once. */
function ExcelWay({ type }: { readonly type: CatalogKey }): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const origin = useOriginState(t('navigation.home'));
  const [busy, setBusy] = useState(false);

  async function template(): Promise<void> {
    setBusy(true);
    try {
      const { data } = await api.request<{ data: DocumentTypeDescription }>({
        path: `documents/${type}`,
      });
      const title = t(data.title);
      await downloadImportTemplate(api, {
        type,
        title,
        titles: importFieldTitles(data, t),
        locale: i18n.language,
        suffix: t('excel.import.templateSuffix'),
      });
    } catch {
      toaster.show({ type: 'error', title: t('excel.errors.download') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <WayCard
      icon={FileSpreadsheetIcon}
      tone='green'
      primary
      title={t(
        type === 'item' ? 'homeSetup.excel.itemTitle' : 'homeSetup.excel.title',
      )}
      text={t('homeSetup.excel.text')}
    >
      <Button
        className={TOUCH}
        nativeButton={false}
        render={<Link to={`/excel/import/${type}`} state={origin} />}
      >
        {t('homeSetup.excel.upload')}
      </Button>
      <PendingButton
        variant='outline'
        className={TOUCH}
        busy={busy}
        // The same words while it works: a longer label would widen the button and push it onto a second line.
        pendingLabel={t('homeSetup.excel.template')}
        onClick={() => void template()}
      >
        {t('homeSetup.excel.template')}
      </PendingButton>
    </WayCard>
  );
}

/** The catalog's own add form, over the home page. */
function AddWay({
  type,
  primary,
  onAdd,
}: {
  readonly type: CatalogKey;
  readonly primary: boolean;
  readonly onAdd: (type: CatalogKey) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const { can } = useDocumentCan(type, 'create');
  if (!can) return null;
  // The form's module is fetched as soon as the pointer or the keyboard reaches the button.
  const warm = () => {
    void import('./setup-add.js');
    void import('../catalogs/quick-create.js');
  };
  return (
    <WayCard
      icon={PlusIcon}
      tone='blue'
      title={t(`homeSetup.ways.${type}.title`)}
      text={t(`homeSetup.ways.${type}.text`)}
    >
      <Button
        variant={primary ? 'default' : 'outline'}
        className={cn(TOUCH, !primary && 'border-primary text-primary')}
        onPointerEnter={warm}
        onFocus={warm}
        onClick={() => onAdd(type)}
      >
        {t(`homeSetup.ways.${type}.action`)}
      </Button>
    </WayCard>
  );
}

/** A page of the app that does the job; closing or leaving it comes back here (`#lib/return-origin`). */
function OpenWay({
  way,
  links,
}: {
  readonly way: OpenKey;
  readonly links: DocumentLinks;
}): ReactElement | null {
  const { t } = useTranslation();
  const origin = useOriginState(t('navigation.home'));
  const createPath = (type: string) =>
    links.creates.find((create) => create.type === type)?.path;
  const withQuery = (path: string | undefined, query: string) =>
    path && `${path}?${query}`;
  const to = {
    openingInvoices: () => links.listPath('openingInvoices'),
    openingJournal: () =>
      withQuery(createPath('journalEntry'), 'voucherType=openingEntry'),
    user: () => links.listPath('userCreate'),
    openingStock: () =>
      withQuery(createPath('stockReconciliation'), 'purpose=openingStock'),
    customerDebts: () => links.listPath('customerDebts'),
    supplierDebts: () => links.listPath('supplierDebts'),
    manufacturing: () => links.listPath('manufacturing'),
    bom: () => links.listPath('bomCreate'),
    asset: () => createPath('asset'),
  }[way]();
  if (!to) return null;
  // The one thing the step is for is the filled button; a second page beside it is outlined.
  const main =
    way === 'user' ||
    way === 'openingStock' ||
    way === 'bom' ||
    way === 'asset';
  return (
    <WayCard
      icon={
        way === 'user' || way === 'bom' || way === 'asset'
          ? PlusIcon
          : way === 'manufacturing'
            ? Settings2Icon
            : PencilLineIcon
      }
      tone='blue'
      title={t(`homeSetup.ways.${way}.title`)}
      text={t(`homeSetup.ways.${way}.text`)}
    >
      <Button
        variant={main ? 'default' : 'outline'}
        className={cn(TOUCH, !main && 'border-primary text-primary')}
        nativeButton={false}
        render={<Link to={to} state={origin} />}
      >
        {t(`homeSetup.ways.${way}.action`)}
      </Button>
    </WayCard>
  );
}

/** Each line of the Company step opens the page where that line is edited (owner 2026-12-15: one shared button went to a page without the regime or the year). */
function Company({
  status,
  links,
}: {
  readonly status: SetupStatus;
  readonly links: {
    readonly company: string | undefined;
    readonly chart: string | undefined;
    readonly year: string | undefined;
  };
}): ReactElement {
  const { t, i18n } = useTranslation();
  const origin = useOriginState(t('navigation.home'));
  // The regime cannot change once an entry names the accounts (same fact the chart page shows); only asked when the chart page can open.
  const chartStatus = useListData<{ data: { hasEntries: boolean } }>(
    'accounting/charts/status',
    { active: Boolean(links.chart), remember: true },
  ).data?.data;
  const chartLocked = chartStatus?.hasEntries === true;
  const start = status.fiscalYear?.start;
  // With Kế toán off the regime and the fiscal year stay out of sight, as everywhere else.
  const noAccounting = useFeatureOff('accounting');
  const rows: readonly {
    key: 'name' | 'taxId' | 'chart' | 'year';
    value: string | undefined | null;
    to: string | undefined;
    note?: string;
    fill?: string;
  }[] = [
    {
      key: 'name',
      value: status.company.name,
      to: links.company && `${links.company}#name`,
    },
    {
      key: 'taxId',
      value: status.company.taxId,
      to: links.company && `${links.company}#taxId`,
      fill: t('homeSetup.company.fillTaxId'),
    },
    {
      key: 'chart',
      value:
        status.chart.key === 'vn_tt99_2025'
          ? t('homeSetup.company.tt99')
          : status.chart.key === 'vn_tt133_2016'
            ? t('homeSetup.company.tt133')
            : t('homeSetup.company.fromFile'),
      to: chartLocked ? undefined : links.chart,
      ...(chartLocked ? { note: t('homeSetup.company.chartLocked') } : {}),
    },
    {
      key: 'year',
      value:
        start &&
        new Intl.DateTimeFormat(i18n.language, {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(`${start}T00:00:00Z`)),
      to: links.year,
    },
  ];
  return (
    <dl className='my-4 grid gap-x-8 gap-y-3 text-sm sm:grid-cols-[max-content_1fr]'>
      {(noAccounting ? rows.slice(0, 2) : rows).map(
        ({ key, value, to, note, fill }) => (
          <div key={key} className='sm:col-span-2 sm:grid sm:grid-cols-subgrid'>
            <dt className='text-muted-foreground'>
              {t(`homeSetup.company.${key}`)}
            </dt>
            <dd className='flex min-w-0 flex-col'>
              <span className='flex flex-wrap items-center gap-x-3 gap-y-1'>
                <span
                  className={cn(
                    'font-medium break-words',
                    !value && fill && 'text-(--status-warning)',
                  )}
                >
                  {value || t('homeSetup.company.none')}
                </span>
                {to ? (
                  <Link
                    to={to}
                    state={origin}
                    data-slot={`company-${key}-link`}
                    className='inline-flex items-center font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11'
                  >
                    {!value && fill ? fill : t('homeSetup.company.editRow')}
                  </Link>
                ) : null}
              </span>
              {note ? (
                <span className='text-xs text-muted-foreground'>{note}</span>
              ) : null}
            </dd>
          </div>
        ),
      )}
    </dl>
  );
}
