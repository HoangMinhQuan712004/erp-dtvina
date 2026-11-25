import { useTranslation } from '@nocobase/i18n/client';

/** The same name starting a sentence. */
export function capitalized(text: string): string {
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
}

/** A catalog's name inside a sentence ("nhóm hàng"). */
export function useCatalogNoun(): (key: string) => string {
  const { t, i18n } = useTranslation();
  return (key) => t(`catalogs.types.${key}`).toLocaleLowerCase(i18n.language);
}

export function fieldId(prefix: string, name: string): string {
  return `${prefix}-${name.replace(/\./gu, '-')}`;
}
