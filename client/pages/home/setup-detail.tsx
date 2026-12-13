import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { FileSpreadsheetIcon, PencilLineIcon, PlusIcon } from 'lucide-react';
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
];

type Way =
  | { readonly kind: 'excel'; readonly type: CatalogKey }
  | { readonly kind: 'add'; readonly type: CatalogKey }
  | {
      readonly kind: 'open';
      readonly key: 'openingInvoices' | 'openingJournal' | 'user';
    };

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
};

const TOUCH = 'pointer-coarse:h-11';

/** One step: what it is for, the ways to do it, and the two ways past it. */
export function SetupDetail({
  status,
  name,
  step,
  onAdd,
  onSkip,
  onLater,
}: {
  readonly status: SetupStatus;
  readonly name: StepName;
  /** Undefined for the company. */
  readonly step: SetupStep | undefined;
  readonly onAdd: (type: CatalogKey) => void;
  readonly onSkip: (key: SetupStepKey) => void;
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
      <h3 className='font-heading text-lg font-semibold'>
        {t(`homeSetup.steps.${name}.title`)}
      </h3>
      <p className='mt-0.5 max-w-prose text-sm text-muted-foreground'>
        {t(`homeSetup.steps.${name}.text`)}
      </p>
      {step?.done ? (
        <div className='mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm'>
          <p className='font-medium'>
            {t('homeSetup.have', { what: countText(step) })}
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
        <Company status={status} to={links.listPath('company')} />
      )}
      <div className='mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-3'>
        {step && !step.done && !step.skipped ? (
          <Button
            variant='ghost'
            className={cn('-ml-3', TOUCH)}
            onClick={() => onSkip(step.key)}
          >
            {t('homeSetup.guide.skip')}
          </Button>
        ) : null}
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
  readonly way: 'openingInvoices' | 'openingJournal' | 'user';
  readonly links: DocumentLinks;
}): ReactElement | null {
  const { t } = useTranslation();
  const origin = useOriginState(t('navigation.home'));
  const journal = links.creates.find(
    (create) => create.type === 'journalEntry',
  )?.path;
  const to =
    way === 'openingInvoices'
      ? links.listPath('openingInvoices')
      : way === 'user'
        ? links.listPath('userCreate')
        : journal && `${journal}?voucherType=openingEntry`;
  if (!to) return null;
  return (
    <WayCard
      icon={way === 'user' ? PlusIcon : PencilLineIcon}
      tone='blue'
      title={t(`homeSetup.ways.${way}.title`)}
      text={t(`homeSetup.ways.${way}.text`)}
    >
      <Button
        variant={way === 'user' ? 'default' : 'outline'}
        className={cn(TOUCH, way !== 'user' && 'border-primary text-primary')}
        nativeButton={false}
        render={<Link to={to} state={origin} />}
      >
        {t(`homeSetup.ways.${way}.action`)}
      </Button>
    </WayCard>
  );
}

function Company({
  status,
  to,
}: {
  readonly status: SetupStatus;
  readonly to: string | undefined;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const origin = useOriginState(t('navigation.home'));
  const start = status.fiscalYear?.start;
  const rows = [
    ['name', status.company.name],
    ['taxId', status.company.taxId],
    [
      'chart',
      status.chart.key === 'vn_tt99_2025'
        ? t('homeSetup.company.tt99')
        : status.chart.key === 'vn_tt133_2016'
          ? t('homeSetup.company.tt133')
          : t('homeSetup.company.fromFile'),
    ],
    [
      'year',
      start &&
        new Intl.DateTimeFormat(i18n.language, {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(`${start}T00:00:00Z`)),
    ],
  ] as const;
  return (
    <div className='my-4 flex flex-col items-start gap-3'>
      <dl className='grid gap-x-8 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]'>
        {rows.map(([key, value]) => (
          <div key={key} className='sm:col-span-2 sm:grid sm:grid-cols-subgrid'>
            <dt className='text-muted-foreground'>
              {t(`homeSetup.company.${key}`)}
            </dt>
            <dd className='font-medium break-words'>
              {value || t('homeSetup.company.none')}
            </dd>
          </div>
        ))}
      </dl>
      {to ? (
        <Button
          variant='outline'
          className={TOUCH}
          nativeButton={false}
          render={<Link to={to} state={origin} />}
        >
          {t('homeSetup.company.edit')}
        </Button>
      ) : null}
    </div>
  );
}
