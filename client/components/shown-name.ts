import { useTranslation } from '@nocobase/i18n/client';

/** The id the server gives what the software made by itself, such as a request of the night job (#225). */
export const SOFTWARE = 'system';

/** A person's name as written on a paper; what the software made reads "Tự động", never an empty figure. */
export function useShownName(): (
  person:
    | { readonly id: string | number; readonly name?: string | null }
    | null
    | undefined,
) => string {
  const { t } = useTranslation();
  return (person) =>
    person?.id === SOFTWARE
      ? t('identity.automatic')
      : (person?.name?.trim() ?? '');
}
