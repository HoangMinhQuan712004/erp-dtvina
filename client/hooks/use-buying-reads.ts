import { useCan } from '@nocobase/app-plugin-authorization/client';

import { useFeatureOff } from '#lib/features';

/**
 * Where a purchase form reads the settings, the company, the rate and the tax rule: Mua hàng's own routes
 * (`/api/purchasing/…`) while Kế toán is off, and for a person who may not read the accounting settings; the accounting
 * routes otherwise, as before. `pending` until the permission is known: nothing is asked meanwhile.
 */
export function useBuyingReads(): 'purchasing' | 'accounting' | 'pending' {
  const booksOff = useFeatureOff('accounting');
  const books = useCan(
    {
      resource: { type: 'settings', id: 'accounting.settings' },
      action: 'read',
    },
    { enabled: !booksOff },
  );
  if (booksOff) return 'purchasing';
  if (books.isPending) return 'pending';
  return books.can ? 'accounting' : 'purchasing';
}

/**
 * The same question for a sales form: Bán hàng's own routes (`/api/sales/…`) while Kế toán is off, and for a person who may not
 * read the accounting settings; the accounting routes otherwise.
 */
export function useSellingReads(): 'sales' | 'accounting' | 'pending' {
  const reads = useBuyingReads();
  return reads === 'purchasing' ? 'sales' : reads;
}
