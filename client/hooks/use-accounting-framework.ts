import { useApiClient, type ApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import { useFeatures } from '#lib/features';

/**
 * Which circular the company keeps its books under (docs/design/accounting-fields/tt133.md 5): `tt99` (Thông tư 99/2025) or `tt133`
 * (Thông tư 133/2016). The server reads it from the company's chart of accounts; the menu and the statement pages ask once per
 * session and show only the set of statements of that regime. `undefined` while it is being read; a failed read counts as `tt99`
 * (what the application always was), so a menu never stays empty.
 */
export type AccountingFramework = 'tt99' | 'tt133';

/**
 * The statements the company reports now (docs/design/accounting-fields/bctc-bo-sung.md 1): the regime, the basis of the current
 * fiscal year (`goingConcern`, `notGoingConcern` or `micro`) and the forms that basis has. The menu follows it.
 */
export interface AccountingStatements {
  readonly framework: AccountingFramework;
  readonly basis: 'goingConcern' | 'notGoingConcern' | 'micro';
  readonly forms: readonly string[];
}

const asked = new WeakMap<ApiClient, Promise<AccountingStatements>>();

function statementsOf(api: ApiClient): Promise<AccountingStatements> {
  const known = asked.get(api);
  if (known) return known;
  const request = api
    .request<{
      data: {
        framework: AccountingFramework;
        basis?: AccountingStatements['basis'];
        forms?: string[];
      };
    }>({ path: 'accounting/financial/framework' })
    .then(({ data }): AccountingStatements => {
      const framework = data.framework === 'tt133' ? 'tt133' : 'tt99';
      return {
        framework,
        basis: data.basis ?? 'goingConcern',
        forms: data.forms ?? [],
      };
    })
    .catch((): AccountingStatements => ({
      framework: 'tt99',
      basis: 'goingConcern',
      forms: [],
    }));
  asked.set(api, request);
  return request;
}

const listeners = new Set<() => void>();

/** Asks again, in the views that are open too: after the chart of accounts was loaded the regime may have changed. */
export function forgetAccountingFramework(api: ApiClient): void {
  asked.delete(api);
  for (const listener of listeners) listener();
}

export function useAccountingStatements(): AccountingStatements | undefined {
  const api = useApiClient();
  const [state, setState] = useState<{
    api: ApiClient;
    value: AccountingStatements;
  }>();
  // Kế toán off (.agents/rules/features.md, "Phần client"): there are no statements and the path is closed; nothing is
  // asked before the answer about the switches is known.
  // Nor before the person is signed in: the closed path answers 404 FEATURE_OFF even to a stranger, once per page load.
  const { status, answer, signedIn } = useFeatures();
  const skip =
    status === 'pending' ||
    signedIn === false ||
    answer.disabled.includes('accounting');
  useEffect(() => {
    if (skip) return;
    let active = true;
    const read = () =>
      void statementsOf(api).then((value) => {
        if (active) setState({ api, value });
      });
    read();
    listeners.add(read);
    return () => {
      active = false;
      listeners.delete(read);
    };
  }, [api, skip]);
  return !skip && state?.api === api ? state.value : undefined;
}

export function useAccountingFramework(): AccountingFramework | undefined {
  return useAccountingStatements()?.framework;
}
