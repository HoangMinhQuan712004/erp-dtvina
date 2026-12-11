import { useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useCallback } from 'react';

import { useListData } from '#hooks/use-list-data';
import { remember } from '#lib/remembered-answers';

/** `GET /api/erp/setup` (server/accounting/setup.ts). */
export interface SetupStatus {
  readonly declared: boolean;
  readonly company: { readonly name: string; readonly taxId: string | null };
  readonly chart: { readonly loaded: boolean; readonly key: string | null };
  readonly fiscalYear: { readonly start: string } | null;
  readonly guide: {
    readonly hidden: boolean;
    readonly items: SetupGuideItems | null;
  } | null;
}

export interface SetupGuideItems {
  readonly bankAccount: boolean;
  readonly customers: boolean;
  readonly suppliers: boolean;
  readonly warehouses: boolean;
  readonly items: boolean;
  readonly openingBalances: boolean;
  readonly users: boolean;
}

export const SETUP_PATH = 'erp/setup';

const SETUP_UPDATE = {
  resource: { type: 'settings', id: 'accounting.settings' },
  action: 'update',
} as const;

/**
 * The first setup, for whoever may do it; nobody else asks the server. `waiting` is true until it is known what the home
 * page should show, so the ordinary page never flashes before the declaration form. A failed read leaves the ordinary page.
 */
export function useSetup(): {
  readonly waiting: boolean;
  readonly status: SetupStatus | undefined;
  /** Takes a newer status the server answered with, now and for the next visit. */
  readonly take: (status: SetupStatus) => void;
} {
  const api = useApiClient();
  const may = useCan(SETUP_UPDATE);
  const read = useListData<{ data: SetupStatus }>(SETUP_PATH, {
    active: may.can,
    remember: true,
  });
  const { replaceData } = read;
  const take = useCallback(
    (status: SetupStatus) => {
      remember(api, SETUP_PATH, { data: status });
      replaceData({ data: status });
    },
    [api, replaceData],
  );
  const status = may.can ? read.data?.data : undefined;
  return {
    waiting: may.isPending || (may.can && !status && !read.error),
    status,
    take,
  };
}
