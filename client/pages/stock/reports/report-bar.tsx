import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Ellipsis,
  FileSpreadsheet,
  Layers,
  Landmark,
  ListFilter,
  Package,
  RefreshCw,
  Warehouse,
} from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { cn } from 'cn';

import { CustomReportsMenu } from '#components/accounting-report/custom-reports';
import { CatalogPicker } from '#components/catalog-picker';
import { DateRangeField } from '#components/date-range-panel';
import { usePeriodPresets } from '#components/data-table';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Alert, AlertTitle } from '#components/ui/alert';
import { SortSlotContext } from '#components/data-table/sort-slot';
import { PHONE_QUERY, useMediaQuery } from '#components/list-detail/layout';
import { PhoneReportFilters } from '#components/list-detail/report-filters';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';
import { Skeleton } from '#components/ui/skeleton';
import type { Tone } from '#components/tone';

import { useStockBreadcrumb, useStockExport, type Params } from './model.js';
import { useFeatureOff } from '#lib/features';

export type StockReportKey =
  'ledger' | 'balance' | 'book' | 'summary' | 'comparison';

/**
 * The frame the K3 report screens share (docs/design/kho-ui.md, mục 3 đến 5): the head with "Xuất Excel" and what the screen adds, the
 * filter row (pickers on the Kho options endpoint, the date range, "Báo cáo đã lưu") and the states of the result.
 */
const TONE: Tone = 'teal';
const SOURCE = 'stock/reports/options';

type Kind = 'warehouse' | 'item' | 'group' | 'account';
const KIND: Record<
  Kind,
  {
    readonly source: string;
    readonly icon: typeof Warehouse;
  }
> = {
  warehouse: { source: 'warehouse', icon: Warehouse },
  item: { source: 'item', icon: Package },
  group: { source: 'itemGroup', icon: Layers },
  account: { source: 'account', icon: Landmark },
};

export function ReportPicker({
  kind,
  value,
  onChange,
}: {
  readonly kind: Kind;
  readonly value: string;
  readonly onChange: (id: string) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const noGroups = useFeatureOff('itemGroup');
  const noAccounting = useFeatureOff('accounting');
  const own = KIND[kind];
  // Application change (.agents/rules/features.md): no filter on a switched-off part.
  if ((kind === 'group' && noGroups) || (kind === 'account' && noAccounting))
    return null;
  return (
    <div
      className={cn('w-full min-w-0', kind === 'item' ? 'sm:w-64' : 'sm:w-44')}
      data-slot={`stock-report-${kind}`}
    >
      <CatalogPicker
        label={t(`stockReports.common.${kind}`)}
        noun={t(`stockReports.common.${kind}Noun`)}
        source={`${SOURCE}/${own.source}`}
        value={value || null}
        onChange={(id) => onChange(id ?? '')}
        icon={own.icon}
        tone={TONE}
        clearable
        clamp={1}
        emptyText={t(
          `stockReports.common.all${kind === 'group' ? 'Groups' : kind === 'item' ? 'Items' : kind === 'account' ? 'Accounts' : 'Warehouses'}`,
        )}
      />
    </div>
  );
}

export function ReportRange({
  from,
  to,
  onChange,
}: {
  readonly from: string;
  readonly to: string;
  readonly onChange: (from: string, to: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const presets = usePeriodPresets({ periodGroups: ['past', 'current'] });
  return (
    <DateRangeField
      className='w-full sm:w-72 max-sm:[&_button>svg:first-child]:hidden'
      label={t('stockReports.common.range')}
      from={from}
      to={to}
      presets={presets}
      onChange={onChange}
    />
  );
}

/**
 * The head of a report page and its filter row (mock so-kho, ton-kho): the pickers, "Lọc" (the filters that do not fit the row, in a
 * popover), what the screen adds, "Báo cáo đã lưu", then at the end "Xuất Excel" and "⋯". `reportKey` is the key of the saved
 * reports (`stock.<report>`); the Excel file is made in the background and downloads when it is ready.
 */
export function ReportFrame({
  title,
  icon,
  reportKey,
  params,
  actions,
  filters,
  more,
  moreCount = 0,
  inline,
  saved = true,
  menu = true,
  onRefresh,
  below,
  strip,
  children,
}: {
  readonly title: string;
  readonly icon: typeof Warehouse;
  readonly reportKey: StockReportKey;
  readonly params: Params;
  /** The buttons of the head (the print button). */
  readonly actions?: ReactNode;
  readonly filters: ReactNode;
  /** What "Lọc" opens; without it the button is not drawn. */
  readonly more?: ReactNode;
  /** How many of those filters are on, drawn on the button. */
  readonly moreCount?: number;
  /** Toggles that stand in the row after "Lọc" (the "Hàng hết tồn" chip). */
  readonly inline?: ReactNode;
  readonly saved?: boolean;
  readonly menu?: boolean;
  readonly onRefresh?: () => void;
  /** Under the filter row, above the strip (the tabs of Tồn kho). */
  readonly below?: ReactNode;
  readonly strip?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  // Saved reports are kept by the books' own path, closed with Kế toán off (.agents/rules/features.md).
  const noBooks = useFeatureOff('accounting');
  const { t } = useTranslation();
  const toaster = useToaster();
  const phone = useMediaQuery(PHONE_QUERY);
  const [sortSlot, setSortSlot] = useState<HTMLElement | null>(null);
  const [, setSearch] = useSearchParams();
  const [busy, setBusy] = useState(false);
  useStockBreadcrumb(`stockReports.${reportKey}.title`);
  const exporter = useStockExport(reportKey, params, title);
  const query = new URLSearchParams(
    Object.entries(params).filter(
      ([key, value]) => value !== '' && key !== 'page',
    ),
  ).toString();
  const runExport = (): void => {
    setBusy(true);
    exporter
      .start()
      .catch(() =>
        toaster.show({
          type: 'error',
          title: t('stockReports.common.excelFailed'),
        }),
      )
      .finally(() => setBusy(false));
  };
  const savedMenu =
    saved && !noBooks ? (
          <CustomReportsMenu
            reportKey={`stock.${reportKey}`}
            query={query}
            apply={(saved) =>
              setSearch(new URLSearchParams(saved), { replace: true })
            }
          />
        ) : null;
  const menuButton =
    menu ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  type='button'
                  variant='secondary'
                  size='icon-sm'
                  data-slot='stock-report-menu'
                  aria-label={t('listToolbar.more')}
                  className='shrink-0 pointer-coarse:size-11'
                />
              }
            >
              <Ellipsis aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end' className='w-auto min-w-48'>
              {onRefresh ? (
                <DropdownMenuItem
                  className='pointer-coarse:min-h-11'
                  onClick={onRefresh}
                >
                  <RefreshCw aria-hidden />
                  {t('stockReports.common.refresh')}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                className='pointer-coarse:min-h-11 sm:hidden'
                disabled={busy}
                onClick={runExport}
              >
                <FileSpreadsheet aria-hidden />
                {t('stockReports.common.excel')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null;
  return (
    <PageContainer data-slot={`stock-report-${reportKey}`}>
      <PageHeader
        title={title}
        icon={icon}
        tone={TONE}
        compact
        // A phone's "⋯" stands beside the title: in the filter row it cut the period short (bug #151).
        inlineActions={!actions}
        actions={
          <>
            {actions}
            {phone ? menuButton : null}
          </>
        }
      />
      <div
        data-slot='stock-report-filters'
        className='flex flex-wrap items-center gap-2'
      >
        {phone ? (
          <div className='min-w-0 flex-1'>
            <PhoneReportFilters
              filters={filters}
              more={more}
              moreCount={moreCount}
              inline={
                <>
                  {inline}
                  {savedMenu}
                </>
              }
              sortSlot={setSortSlot}
            />
          </div>
        ) : (
          <>
        {filters}
        {more ? (
          <Popover>
            <PopoverTrigger
              render={
                <Button
                  type='button'
                  variant='secondary'
                  size='sm'
                  data-slot='stock-report-more-filters'
                  className='relative shrink-0 pointer-coarse:min-h-11'
                />
              }
            >
              <ListFilter aria-hidden />
              {t('dataTable.filter.button')}
              {moreCount ? (
                <span
                  aria-hidden='true'
                  className='absolute -top-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-[10px] font-medium text-primary-foreground tabular-nums'
                >
                  {moreCount}
                </span>
              ) : null}
            </PopoverTrigger>
            <PopoverContent align='start' className='w-72'>
              {more}
            </PopoverContent>
          </Popover>
        ) : null}
        {inline}
            {savedMenu}
            <span className='flex-1' aria-hidden />
          </>
        )}
        {exporter.can ? (
        <Button
          type='button'
          variant='secondary'
          size='sm'
          disabled={busy}
          data-slot='stock-report-excel'
          className='max-sm:hidden'
          onClick={runExport}
        >
          <FileSpreadsheet aria-hidden />
          {t('stockReports.common.excel')}
        </Button>
        ) : null}
        {phone ? null : menuButton}
      </div>
      <SortSlotContext.Provider value={sortSlot}>
        {below}
        {strip}
        {children}
      </SortSlotContext.Provider>
      {exporter.dialog}
    </PageContainer>
  );
}

export function ReportState({
  loading,
  error,
  retry,
  children,
}: {
  readonly loading: boolean;
  readonly error: unknown;
  readonly retry: () => void;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  if (error)
    return (
      <Alert variant='destructive'>
        <AlertTitle className='flex items-center gap-3'>
          {t('stockReports.common.failed')}
          <Button type='button' size='sm' variant='outline' onClick={retry}>
            {t('stockReports.common.retry')}
          </Button>
        </AlertTitle>
      </Alert>
    );
  if (loading) return <Skeleton className='h-64 w-full' />;
  return <>{children}</>;
}

export interface CardField {
  readonly label: string;
  readonly value: ReactNode;
  readonly danger?: boolean;
}

/** One row of a report as a phone card (below 768px the tables give way to cards): a title and a date, a note, and the figures each under its own small name. */
export function ReportCard({
  title,
  aside,
  note,
  fields,
  to,
  slot,
}: {
  readonly title: ReactNode;
  readonly aside?: ReactNode;
  readonly note?: ReactNode;
  readonly fields: readonly CardField[];
  readonly to?: string;
  readonly slot: string;
}): ReactElement {
  return (
    <div
      data-slot={slot}
      className={
        'relative flex flex-col gap-1 rounded-lg border bg-card p-3 text-sm' +
        (to ? ' hover:bg-muted/40' : '')
      }
    >
      <span className='flex items-baseline justify-between gap-3'>
        {to ? (
          <Link
            to={to}
            className='min-w-0 font-medium after:absolute after:inset-0 pointer-coarse:flex pointer-coarse:min-h-11 pointer-coarse:items-center'
          >
            {title}
          </Link>
        ) : (
          <span className='min-w-0 font-medium'>{title}</span>
        )}
        {aside ? (
          <span className='shrink-0 tabular-nums text-muted-foreground'>
            {aside}
          </span>
        ) : null}
      </span>
      {note ? (
        <span className='text-xs text-muted-foreground'>{note}</span>
      ) : null}
      <span className='grid grid-cols-2 gap-x-3 gap-y-1 pt-1'>
        {fields.map((field) => (
          <span key={field.label} className='flex min-w-0 flex-col'>
            <span className='text-xs text-muted-foreground'>{field.label}</span>
            <span
              className={
                'tabular-nums' + (field.danger ? ' text-destructive' : '')
              }
            >
              {field.value}
            </span>
          </span>
        ))}
      </span>
    </div>
  );
}
