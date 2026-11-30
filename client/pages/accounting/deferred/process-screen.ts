import { today } from '../invoices/draft.js';
import type { ScreenConfig } from '../doc-screen/types.js';
import { addMonthsText } from '../invoices/deferred.js';
import { PROCESS_DEFERRED_STATIC } from './process-config.js';
import { ProcessDeferredFields } from './process-fields.js';

/**
 * Chạy phân bổ: approved to book the deferred periods of the stretch, cancelled to undo them (its bookings are reversed by the
 * server). process_deferred_accounting.js `onload`: a new run starts from a month before the posting day up to it.
 */
export const PROCESS_DEFERRED_SCREEN: ScreenConfig = {
  ...PROCESS_DEFERRED_STATIC,
  approvable: true,
  Fields: ProcessDeferredFields,
  initial: () => {
    const day = today();
    return {
      postingDate: day,
      startDate: addMonthsText(day, -1),
      endDate: day,
    };
  },
};
