import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState } from 'react';

import { PARAM, refusalOf } from './model.js';

/** Runs a change, says it was saved or why not, and reads the page again either way. */
export function useChange(reload: () => void) {
  const { t } = useTranslation();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  const run = async (
    work: () => Promise<unknown>,
    saved: string,
  ): Promise<boolean> => {
    setBusy(true);
    try {
      await work();
      toaster.show({ type: 'success', title: saved });
      return true;
    } catch (error) {
      const refusal = refusalOf(error);
      toaster.show({
        type: 'error',
        title: t(refusal.key ?? 'numbering.admin.failed'),
      });
      return false;
    } finally {
      setBusy(false);
      reload();
    }
  };
  return { busy, run };
}

/** Where a drawer of `type` opens: a child route of the page, with the type in the URL. */
export const toType = (
  pathname: string,
  type: string,
  extra: Record<string, string> = {},
) => ({
  pathname,
  search: `?${new URLSearchParams({ [PARAM.type]: type, ...extra })}`,
});
