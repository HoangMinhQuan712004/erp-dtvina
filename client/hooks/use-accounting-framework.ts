import { useApiClient, type ApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

/**
 * Which circular the company keeps its books under (docs/design/accounting-fields/tt133.md 5): `tt99` (Thông tư 99/2025) or `tt133`
 * (Thông tư 133/2016). The server reads it from the company's chart of accounts; the menu and the statement pages ask once per
 * session and show only the set of statements of that regime. `undefined` while it is being read; a failed read counts as `tt99`
 * (what the application always was), so a menu never stays empty.
 */
export type AccountingFramework = 'tt99' | 'tt133';

const asked = new WeakMap<ApiClient, Promise<AccountingFramework>>();

function frameworkOf(api: ApiClient): Promise<AccountingFramework> {
  const known = asked.get(api);
  if (known) return known;
  const request = api
    .request<{ data: { framework: AccountingFramework } }>({
      path: 'accounting/financial/framework',
    })
    .then(({ data }) => (data.framework === 'tt133' ? 'tt133' : 'tt99'))
    .catch(() => 'tt99' as const);
  asked.set(api, request);
  return request;
}

/** Asks again the next time: after the chart of accounts was loaded the regime may have changed. */
export function forgetAccountingFramework(api: ApiClient): void {
  asked.delete(api);
}

export function useAccountingFramework(): AccountingFramework | undefined {
  const api = useApiClient();
  const [state, setState] = useState<{
    api: ApiClient;
    value: AccountingFramework;
  }>();
  useEffect(() => {
    let active = true;
    void frameworkOf(api).then((value) => {
      if (active) setState({ api, value });
    });
    return () => {
      active = false;
    };
  }, [api]);
  return state?.api === api ? state.value : undefined;
}
