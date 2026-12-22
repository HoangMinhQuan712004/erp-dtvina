import { useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useCallback } from 'react';

import { useListData } from '#hooks/use-list-data';
import { remember } from '#lib/remembered-answers';
import { useCompanyItem } from '#lib/features';

/** The steps after the declaration, in the order the server sends them (server/accounting/setup.ts). */
export type SetupStepKey =
  | 'bank'
  | 'customers'
  | 'suppliers'
  | 'stock'
  | 'opening'
  | 'users'
  // With Kế toán off, for the parts that are on.
  | 'openingStock'
  | 'openingDebts'
  | 'boms'
  | 'assets';

export interface SetupStep {
  readonly key: SetupStepKey;
  readonly done: boolean;
  readonly skipped: boolean;
  /** Stops at the cap of a list's total; `capped` says there are more. */
  readonly count: number;
  readonly capped: boolean;
}

export interface SetupGuideData {
  readonly state: 'open' | 'later' | 'finished';
  /** Null once finished. */
  readonly steps: readonly SetupStep[] | null;
}

/** The parts of the setup of Loại công ty and where each stands (server/company-type/apply.ts). */
export interface SetupProgress {
  /** `none`: no type yet; `pending`: begun and not every part is applied; `applied`: over. */
  readonly state: 'none' | 'pending' | 'applied';
  /** Another request is applying the parts right now. */
  readonly busy: boolean;
  readonly regime: string | null;
  readonly parts: readonly {
    readonly key: string;
    readonly state: 'done' | 'waiting' | 'failed';
    readonly error?: { readonly code: string; readonly message: string };
  }[];
}

/** `GET /api/erp/setup`. */
export interface SetupStatus {
  readonly setup?: SetupProgress;
  readonly declared: boolean;
  readonly company: { readonly name: string; readonly taxId: string | null };
  readonly chart: { readonly loaded: boolean; readonly key: string | null };
  readonly fiscalYear: { readonly start: string } | null;
  readonly guide: SetupGuideData | null;
}

export const SETUP_PATH = 'erp/setup';

/** Whether the three steps of the setup are what the page shows: nothing is declared, or a setup that stopped waits to go on. */
export const needsSetup = (status: SetupStatus): boolean =>
  !status.declared || status.setup?.state === 'pending';

/**
 * The first setup, for whoever may do it; nobody else asks the server. `waiting` is true until it is known what the home
 * page should show, so the ordinary page never flashes before the declaration form. A failed read leaves the ordinary page.
 */
export function useSetup(): {
  readonly waiting: boolean;
  readonly status: SetupStatus | undefined;
  /** Takes a newer status the server answered with, now and for the next visit. */
  readonly take: (status: SetupStatus) => void;
  /** Reads it again, after something was added. */
  readonly reload: () => void;
} {
  const api = useApiClient();
  const companyItem = useCompanyItem();
  const may = useCan({
    resource: { type: 'settings', id: companyItem },
    action: 'update',
  });
  const read = useListData<{ data: SetupStatus }>(SETUP_PATH, {
    active: may.can,
    remember: true,
  });
  const { replaceData, reload } = read;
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
    reload,
  };
}
