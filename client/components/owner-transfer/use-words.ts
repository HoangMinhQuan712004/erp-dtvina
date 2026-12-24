import { useTranslation } from '@nocobase/i18n/client';

/**
 * The words a transfer names its records with: the noun in a sentence ("khách hàng") and the short one after a count
 * ("khách"). A document type has no catalog noun and reads "bản ghi".
 */
export function useTransferWords(type: string): {
  readonly noun: string;
  readonly held: string;
} {
  const { t, i18n } = useTranslation();
  const named = t(`catalogs.types.${type}`, { defaultValue: '' });
  const noun = named
    ? named.toLocaleLowerCase(i18n.language)
    : t('ownerTransfer.record');
  return {
    noun,
    held: t(`ownerTransfer.held.${type}`, { defaultValue: noun }),
  };
}
