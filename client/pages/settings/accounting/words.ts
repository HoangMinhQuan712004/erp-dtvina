import { ApiClientError } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';

/** The words of a refused request: `docs.errors.<reason>` for an accounting reason, else the generic failure. */
export function useErrorWords(): (error: unknown) => string {
  const { t, i18n } = useTranslation();
  return (error) => {
    const reason = error instanceof ApiClientError ? error.reason : undefined;
    const key = reason ? `docs.errors.${reason}` : undefined;
    if (key && i18n.exists(key)) return t(key);
    return t('accounting.errors.generic');
  };
}
