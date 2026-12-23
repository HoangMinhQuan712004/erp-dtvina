import { useTranslation } from '@nocobase/i18n/client';
import { useDocumentCan } from '../../routing/document-view-access.js';
import {
  pathUnder,
  useReportsBase,
} from '../../pages/accounting/reports/reports-base.js';
import {
  BookmarkIcon,
  EllipsisIcon,
  FileDownIcon,
  FileTextIcon,
  MailIcon,
  PrinterIcon,
  RefreshCwIcon,
  RotateCcwIcon,
} from 'lucide-react';
import {
  Suspense,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type RefObject,
} from 'react';

import { useExcelExport } from '#components/excel/use-excel-export';
import type { PrintTarget } from '#components/print/model';
import { usePrint } from '#components/print/use-print';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';

import { AutoEmailDialog } from './auto-email-dialog.js';
import { LazyReportPrintDialog } from './lazy-report-print.js';
import { useRegisterMenuHost, useToolbarActions } from './toolbar-actions.js';
import {
  ReportExportDialog,
  type ExportChoices,
} from './report-export-dialog.js';

/** What a report tells the output about itself. */
export interface ReportOutputOptions {
  /** A tree report (accounts under accounts): the export asks for "Include indentation". */
  readonly tree?: boolean;
  /** The screen's own words for a statement's rows and period columns (`labels` of the request). */
  readonly labels?: Readonly<Record<string, string>>;
  /** The Thông tư 99 statement's method. */
  readonly method?: 'indirect' | 'direct';
  /**
   * "In theo mẫu" (`.agents/rules/print.md`): the same figures on a Word or Excel template an accountant owns, for the
   * reports that have templates. It sits in this menu beside "In" so a report has one place for output.
   */
  readonly template?: { readonly target: PrintTarget; readonly title: string };
  /** Reads the report again; ERPNext shows "Refresh" in this menu on a phone only. */
  readonly refresh?: () => void;
}

/** Wide tables (many columns) open the print view on a landscape page. */
const LANDSCAPE = new Set([
  'generalLedger',
  'partyLedger',
  'agingDetail',
  'taxStatement',
  'ledgerCheck',
  'invalidEntries',
  'partySummary',
  'dimensionBalance',
  'budgetVariance',
  'vatReturn',
  'assetRegister',
  'assetDepreciationLedger',
  'assetBalances',
  'foreignPartyBook',
  'foreignPaymentBook',
]);
const LOCALES = ['vi-VN', 'en-US', 'zh-CN'] as const;

/**
 * The ⋯ menu of a report, the one ERPNext's report page has: "In" (the print view) and "Xuất" (the export dialog), each
 * shown when the person may print or export, and "Làm mới" on a phone. Both read the same filters as the screen and the server
 * reads every row, not the page on screen. `start` opens the export dialog, as the "Xuất" entry does.
 */
export function useReportExport(
  report: string,
  filters: Readonly<Record<string, unknown>> | null,
  name: string,
  options: ReportOutputOptions = {},
): {
  readonly button: ReactElement;
  readonly dialog: ReactElement;
  /** Opens the export dialog, as the menu's "Xuất" does. */
  readonly start: () => void;
} {
  const { t, i18n } = useTranslation();
  const exporter = useExcelExport();
  const templatePrint = usePrint();
  const toolbar = useToolbarActions();
  useRegisterMenuHost();
  const [exporting, setExporting] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [autoEmail, setAutoEmail] = useState(false);
  const reportsBase = useReportsBase();
  // Bán hàng's reports have no export right of their own: the one of a type they tell about (server: excel/service.ts).
  const exportsInvoice = useDocumentCan('salesInvoice', 'export').can;
  const exportsOrder = useDocumentCan('salesOrder', 'export').can;
  const exportsDelivery = useDocumentCan('deliveryNote', 'export').can;
  const mayExport =
    reportsBase !== 'sales' ||
    exportsInvoice ||
    exportsOrder ||
    exportsDelivery;
  const locale = LOCALES.find((item) => item === i18n.language);
  const base = {
    report,
    filters: filters ?? {},
    ...(locale ? { locale } : {}),
    ...(options.labels ? { labels: options.labels } : {}),
    ...(options.method ? { method: options.method } : {}),
  };

  const run = (choices: ExportChoices): void => {
    setExporting(false);
    void exporter.start(
      pathUnder(reportsBase, 'accounting/reports/export'),
      {
        ...base,
        format: choices.format,
        includeFilters: choices.includeFilters,
        ...(options.tree
          ? { includeIndentation: choices.includeIndentation }
          : {}),
        ...(choices.format === 'csv'
          ? {
              csv: {
                delimiter: choices.delimiter || ',',
                quoting: choices.quoting,
                decimalSep: choices.decimalSep || '.',
              },
            }
          : {}),
      },
      name,
      choices.background
        ? t('accountingReports.output.backgroundStarted')
        : undefined,
    );
  };

  const button = (
    <>
      {/* On a phone (under 640px) they are hidden, as ERPNext hides its icon group on small screens (page.html: "hidden-xs
          hidden-sm") and shows "Refresh" in its menu there ("visible-xs"): "⋯" holds "Làm mới" and "In" then, and the head keeps
          its room for the title and the page's own buttons (Gross/Net's title wrapped to five lines with two more icons).
          The two icons ERPNext puts at the head of a report, outside "⋯" (query_report.js, set_default_secondary_action):
          "Reload Report" always, "Print" when the person may print. "In" stays in the menu too, as in ERPNext. */}
      {options.refresh ? (
        <Button
          type='button'
          variant='secondary'
          size='icon'
          data-slot='report-reload'
          aria-label={t('accountingReports.output.reload')}
          title={t('accountingReports.output.reload')}
          className='shrink-0 pointer-coarse:size-11 max-sm:hidden'
          onClick={options.refresh}
        >
          <RefreshCwIcon aria-hidden />
        </Button>
      ) : null}
      <Button
        type='button'
        variant='secondary'
        size='icon'
        disabled={!filters}
        data-slot='report-print'
        aria-label={t('accountingReports.output.print')}
        title={t('accountingReports.output.print')}
        className='shrink-0 pointer-coarse:size-11 max-sm:hidden'
        onClick={() => setPrinting(true)}
      >
        <PrinterIcon aria-hidden />
      </Button>
      {/* The report page's menu, a secondary icon button as the list toolbar's "⋯": 44px on a touch screen. */}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              type='button'
              variant='secondary'
              size='icon'
              disabled={!filters}
              data-slot='report-menu'
              aria-label={t('accountingReports.output.menu')}
              title={t('accountingReports.output.menu')}
              className='shrink-0 pointer-coarse:size-11'
            />
          }
        >
          <EllipsisIcon aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align='end' className='w-auto min-w-44'>
          {/* What a phone's toolbar row hands over (toolbar-actions.ts): it has no menu of its own, so this is the only "⋯". */}
          {toolbar.reset ? (
            <DropdownMenuItem
              data-slot='report-menu-reset'
              className='pointer-coarse:min-h-11'
              onClick={toolbar.reset}
            >
              <RotateCcwIcon aria-hidden />
              {t('listToolbar.applied.reset')}
            </DropdownMenuItem>
          ) : null}
          {toolbar.saved ? (
            <DropdownMenuItem
              data-slot='report-menu-saved'
              className='pointer-coarse:min-h-11'
              onClick={toolbar.saved}
            >
              <BookmarkIcon aria-hidden />
              {t('accountingReports.custom.title')}
            </DropdownMenuItem>
          ) : null}
          {options.refresh ? (
            <DropdownMenuItem
              data-slot='report-menu-refresh'
              className='sm:hidden pointer-coarse:min-h-11'
              onClick={options.refresh}
            >
              <RefreshCwIcon aria-hidden />
              {t('accountingReports.output.refresh')}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            data-slot='report-menu-print'
            className='pointer-coarse:min-h-11'
            onClick={() => setPrinting(true)}
          >
            <PrinterIcon aria-hidden />
            {t('accountingReports.output.print')}
          </DropdownMenuItem>
          {options.template && templatePrint.can ? (
            <DropdownMenuItem
              data-slot='report-menu-template'
              className='pointer-coarse:min-h-11'
              onClick={() =>
                templatePrint.start(
                  options.template!.target,
                  options.template!.title,
                )
              }
            >
              <FileTextIcon aria-hidden />
              {t('accountingReports.output.printTemplate')}
            </DropdownMenuItem>
          ) : null}
          {reportsBase === 'sales' ? null : (
            <DropdownMenuItem
              data-slot='report-menu-auto-email'
              className='pointer-coarse:min-h-11'
              onClick={() => setAutoEmail(true)}
            >
              <MailIcon aria-hidden />
              {t('accounting.autoEmail.setup')}
            </DropdownMenuItem>
          )}
          {mayExport ? (
            <DropdownMenuItem
              data-slot='report-menu-export'
              className='pointer-coarse:min-h-11'
              onClick={() => setExporting(true)}
            >
              <FileDownIcon aria-hidden />
              {t('accountingReports.output.export')}
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
  const dialog = (
    <>
      {exporting ? (
        <ReportExportDialog
          open
          title={name}
          tree={Boolean(options.tree)}
          onClose={() => setExporting(false)}
          onRun={run}
        />
      ) : null}
      {printing ? (
        <Suspense fallback={null}>
          <LazyReportPrintDialog
            open
            title={name}
            request={base}
            landscape={LANDSCAPE.has(report)}
            onClose={() => setPrinting(false)}
          />
        </Suspense>
      ) : null}
      {autoEmail ? (
        <AutoEmailDialog
          open
          report={report}
          filters={filters}
          onClose={() => setAutoEmail(false)}
        />
      ) : null}
      {exporter.dialog}
      {templatePrint.dialog}
    </>
  );
  return { button, dialog, start: () => setExporting(true) };
}

/**
 * The width of an element, kept current; 0 until it is laid out (a test without layout). A report draws its table from
 * the width it has, not the window's: the same screen is wide in a window and narrow beside a drawer.
 */
export function useElementWidth<T extends HTMLElement>(): readonly [
  RefObject<T | null>,
  number,
  boolean,
] {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  // True once the width has been read (before the first paint). A child that lays itself out from the width, such as a
  // table choosing its columns, waits for it instead of drawing and measuring once at width 0 (ledger: 3 measures, not 2).
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') {
      setReady(true);
      return;
    }
    const measure = () => setWidth(element.clientWidth);
    setReady(true);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width, ready];
}
