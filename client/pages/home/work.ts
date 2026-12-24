import {
  CalendarClockIcon,
  ClipboardListIcon,
  FilePenLineIcon,
  FileTextIcon,
  HandCoinsIcon,
  HandIcon,
  Link2Icon,
  ReceiptTextIcon,
  StampIcon,
  Undo2Icon,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useState } from 'react';

import { companyToday } from '#lib/company-day';

import { useHomeLinks } from './links.js';
import type { WorkKey } from './model.js';

/**
 * What each kind of work is drawn with and where it opens: the list of its document type on the quick tab that holds
 * exactly those records, the inbox for the approvals, "Việc của tôi" for the work given to the person.
 */
interface WorkMeta {
  readonly icon: LucideIcon;
  /** The document type whose list the row opens. */
  readonly type?: string;
  /** The quick tab of that list. */
  readonly tab?: string;
  /** The page the row opens when it is not a list. */
  readonly to?: string;
}

export const WORK: Readonly<Record<WorkKey, WorkMeta>> = {
  overdueSales: {
    icon: HandCoinsIcon,
    type: 'salesInvoice',
    tab: 'overdue',
  },
  overduePurchase: {
    icon: ReceiptTextIcon,
    type: 'purchaseInvoice',
    tab: 'overdue',
  },
  returned: { icon: Undo2Icon, to: '/inbox?tab=todo&kind=returned' },
  approvals: { icon: StampIcon, to: '/inbox?tab=todo&kind=approval' },
  assigned: { icon: ClipboardListIcon, to: '/work?tab=mine' },
  unclaimed: { icon: HandIcon, to: '/work?tab=queue' },
  purchaseDueSoon: {
    icon: CalendarClockIcon,
    type: 'purchaseInvoice',
    tab: 'unpaid',
  },
  unallocatedPayments: {
    icon: Link2Icon,
    type: 'paymentEntry',
    tab: 'unallocated',
  },
  draftSales: { icon: FilePenLineIcon, type: 'salesInvoice', tab: 'draft' },
  draftPurchase: {
    icon: FileTextIcon,
    type: 'purchaseInvoice',
    tab: 'draft',
  },
  draftVouchers: { icon: FileTextIcon, type: 'journalEntry', tab: 'draft' },
};

/** `YYYY-MM-DD` some days after another. */
export const addDays = (day: string, days: number): string => {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
};

/** Where a kind of work opens, or undefined when the person may not open its list. */
export function useWorkTarget(): (key: WorkKey) => string | undefined {
  const links = useHomeLinks();
  const [today] = useState(() => companyToday());
  return useCallback(
    (key) => {
      const meta = WORK[key];
      if (meta.to) return meta.to;
      const list = links.listPath(meta.type!);
      if (!list) return undefined;
      const query = new URLSearchParams({ tab: meta.tab! });
      // Due in the next seven days: the unpaid tab narrowed to those due days.
      if (key === 'purchaseDueSoon')
        query.set(
          'filter',
          JSON.stringify([
            {
              field: 'dueDate',
              op: 'between',
              value: [today, addDays(today, 7)],
            },
          ]),
        );
      return `${list}?${query.toString()}`;
    },
    [links, today],
  );
}
