import { lazy } from 'react';

/** The print screen, read only when it is first opened (it brings the PDF frame and the print code with it). */
export const LazyPrintDialog = lazy(async () => ({
  default: (await import('./print-dialog.js')).PrintDialog,
}));
