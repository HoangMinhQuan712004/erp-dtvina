import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import { rolePath } from '../data.js';
import {
  barsFromLevels,
  ROLE_COLUMNS,
  roleLook,
  type RoleLevelsOf,
} from './look.js';

export interface RoleLevelsAnswer {
  readonly levels?: RoleLevelsOf & {
    readonly prices: { readonly sell: boolean; readonly buy: boolean };
  };
}

/** The levels of the roles named, and the picture each one has on its card, for a list that offers roles. */
export function useRoleLooks(keys: readonly string[]) {
  const api = useApiClient();
  const wanted = keys.join(',');
  const [found, setFound] = useState<ReadonlyMap<string, RoleLevelsAnswer>>(
    new Map(),
  );
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    void Promise.all(
      wanted.split(',').map((key) =>
        api
          .request<{
            data: RoleLevelsAnswer;
          }>({ path: rolePath(key), signal: controller.signal })
          .then((answer) => [key, answer.data] as const)
          .catch(() => undefined),
      ),
    ).then((all) => {
      if (!controller.signal.aborted)
        setFound(new Map(all.flatMap((item) => (item ? [item] : []))));
    });
    return () => controller.abort();
  }, [api, wanted]);

  return {
    found,
    look: (key: string) =>
      roleLook({ key, unrestricted: false }, ROLE_COLUMNS, (column) =>
        barsFromLevels(found.get(key)?.levels, column),
      ),
  };
}
