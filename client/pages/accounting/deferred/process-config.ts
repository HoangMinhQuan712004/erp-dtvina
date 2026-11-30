import { CalendarClock } from 'lucide-react';

import type { ScreenStatic } from '../doc-screen/routes.js';

/** Chạy phân bổ (process_deferred_accounting.json, B19): the document that books the deferred periods of a stretch of days. */
export const PROCESS_DEFERRED_KEY = 'processDeferredAccounting';
export const PROCESS_DEFERRED_PATH = '/process-deferred';

export const PROCESS_DEFERRED_STATIC: ScreenStatic = {
  key: PROCESS_DEFERRED_KEY,
  icon: CalendarClock,
  path: PROCESS_DEFERRED_PATH,
  // The name the notice of a run that left rows unbooked links to (`/accounting/process-deferred/:id`).
  routeName: 'accountingProcessDeferred',
  titleKey: 'accounting.processDeferred.title',
  text: {
    new: 'accounting.deferred.process.new',
    newTitle: 'accounting.deferred.process.newTitle',
    created: 'accounting.deferred.process.created',
    createFailed: 'accounting.deferred.process.createFailed',
    infoTab: 'accounting.deferred.process.infoTab',
    cancelNote: 'accounting.deferred.process.cancelNote',
  },
};

export const PROCESS_DEFERRED_COLUMNS = [
  'number',
  'status',
  'type',
  'startDate',
  'endDate',
  'postingDate',
  'createdAt',
] as const;
export const PROCESS_DEFERRED_COMMON = ['postingDate', 'ownerId'] as const;
