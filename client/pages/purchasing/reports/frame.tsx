import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Ellipsis,
  FileSpreadsheet,
  Layers,
  ListFilter,
  Package,
  RefreshCw,
  Truck,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { CatalogPicker } from '#components/catalog-picker';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { useFeatureOff } from '#lib/features';

import { ReportRange } from '../../stock/reports/report-bar.js';
import {
  useBuyingBreadcrumb,
  useBuyingExport,
  type Params,
  type ReportKey,
} from './model.js';

export { ReportRange };

const SOURCE = 'purchasing/reports/options';

type Kind = 'supplier' | 'item' | 'itemGroup' | 'warehouse';
const KIND: Record<Kind, { readonly icon: LucideIcon }> = {
  supplier: { icon: Truck },
  item: { icon: Package },
  itemGroup: { icon: Layers },
  warehouse: { icon: Warehouse },
};

/** A filter of a report that picks one record (the server's options of the filters, which leave out what the person may not open). */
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
  // Application change (.agents/rules/features.md): no filter on a switched-off part.
  if (kind === 'itemGroup' && noGroups) return null;
  return (
    <div
      className={cn('w-full min-w-0', kind === 'item' ? 'sm:w-64' : 'sm:w-48')}
      data-slot={`purchasing-report-${kind}`}
    >
      <CatalogPicker
        label={t(`purchasingReports.common.${kind}`)}
        noun={t(`purchasingReports.common.${kind}Noun`)}
        source={`${SOURCE}/${kind}`}
        value={value || null}
        onChange={(id) => onChange(id ?? '')}
        icon={KIND[kind].icon}
        tone='blue'
        clearable
        clamp={1}
        emptyText={t(`purchasingReports.common.all.${kind}`)}
      />
    </div>
  );
}

/**
 * The head of a report page and its filter row (the shape of the Kho reports): the pickers, "Lọc" for what does not fit the row,
 * what the screen adds, then at the end "Xuất Excel" and "⋯". The Excel file is made in the background and downloads when ready.
 */
export function ReportFrame({
  report,
  title,
  icon,
  params,
  filters,
  more,
  moreCount = 0,
  inline,
  actions,
  onRefresh,
  excel = true,
  strip,
  children,
}: {
  readonly report: ReportKey | 'journal';
  readonly title: string;
  readonly icon: LucideIcon;
  readonly params: Params;
  readonly filters: ReactNode;
  /** What "Lọc" opens; without it the button is not drawn. */
  readonly more?: ReactNode;
  readonly moreCount?: number;
  /** Controls that stand in the row after "Lọc" (the choice of figure of the analysis). */
  readonly inline?: ReactNode;
  /** The buttons of the head. */
  readonly actions?: ReactNode;
  readonly onRefresh?: () => void;
  /** The journal has its own print instead of the Excel file. */
  readonly excel?: boolean;
  readonly strip?: ReactNode;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const toaster = useToaster();
  const phone = useMediaQuery(PHONE_QUERY);
  const [sortSlot, setSortSlot] = useState<HTMLElement | null>(null);
  const [busy, setBusy] = useState(false);
  useBuyingBreadcrumb(`purchasingReports.${report}.title`);
  const exporter = useBuyingExport(
    report === 'journal' ? 'analysis' : report,
    params,
    title,
  );
  const offered = excel && exporter.can;
  const runExport = (): void => {
    setBusy(true);
    exporter
      .start()
      .catch(() =>
        toaster.show({
          type: 'error',
          title: t('purchasingReports.common.excelFailed'),
        }),
      )
      .finally(() => setBusy(false));
  };
  return (
    <PageContainer data-slot={`purchasing-report-${report}`}>
      <PageHeader
        title={title}
        icon={icon}
        tone='blue'
        compact
        // A phone's one "⋯" stays in the title row: alone on a row of its own it floated over the filters.
        inlineActions={!actions}
        // Beside the title, not at the end of the filter row: a full row of filters pushed them onto a line of their own.
        actions={
          <>
            {actions}
            {offered ? (
              <Button
                type='button'
                variant='secondary'
                size='sm'
                disabled={busy}
                data-slot='purchasing-report-excel'
                className='max-sm:hidden'
                onClick={runExport}
              >
                <FileSpreadsheet aria-hidden />
                {t('purchasingReports.common.excel')}
              </Button>
            ) : null}
            {onRefresh || offered ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type='button'
                      variant='secondary'
                      size='icon-sm'
                      data-slot='purchasing-report-menu'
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
                      {t('purchasingReports.common.refresh')}
                    </DropdownMenuItem>
                  ) : null}
                  {offered ? (
                    <DropdownMenuItem
                      className='pointer-coarse:min-h-11 sm:hidden'
                      disabled={busy}
                      onClick={runExport}
                    >
                      <FileSpreadsheet aria-hidden />
                      {t('purchasingReports.common.excel')}
                    </DropdownMenuItem>
                  ) : null}
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </>
        }
      />
      <div
        data-slot='purchasing-report-filters'
        className='flex flex-wrap items-center gap-2'
      >
        {phone ? (
          <div className='min-w-0 flex-1'>
            <PhoneReportFilters
              filters={filters}
              more={more}
              moreCount={moreCount}
              inline={inline}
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
                  data-slot='purchasing-report-more-filters'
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
          </>
        )}
      </div>
      <SortSlotContext.Provider value={sortSlot}>
        {strip}
        {children}
      </SortSlotContext.Provider>
      {exporter.dialog}
    </PageContainer>
  );
}

/** A filter of a report that picks one of a few words (the purpose of a request, what the rows of the analysis are). */
export function ReportChoice({
  label,
  value,
  options,
  onChange,
  slot,
}: {
  readonly label: string;
  readonly value: string;
  readonly options: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  readonly onChange: (value: string) => void;
  readonly slot: string;
}): ReactElement {
  return (
    <div className='w-full min-w-0 sm:w-48' data-slot={slot}>
      <Select
        items={options}
        value={value}
        onValueChange={(next) => onChange(String(next))}
      >
        <SelectTrigger
          aria-label={label}
          className='w-full pointer-coarse:h-11'
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
