import { lazy } from 'react';

/** The print view of a report, read only when it is first opened (it brings the PDF drawing code with it). */
export const LazyReportPrintDialog = lazy(async () => ({
  default: (await import('./report-print-dialog.js')).ReportPrintDialog,
}));
