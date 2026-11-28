import { keyExists, type Translate } from '#components/settings-form';

export { keyExists };

/** The words of a row: its label and hint on each tab, with the new rows that have their own keys. */
type Exists = (key: string) => boolean;

export function companyLabel(
  t: Translate,
  exists: Exists,
  name: string,
): string {
  return exists(`accounting.company.labels.${name}`)
    ? t(`accounting.company.labels.${name}`)
    : t(`accounting.company.fields.${name}`);
}

export const companyHint = (t: Translate, name: string): string =>
  t(`accounting.company.hints.${name}`);

export function settingsLabel(
  t: Translate,
  exists: Exists,
  name: string,
): string {
  if (name === 'taxSource') return t('accounting.settings.taxSource.label');
  if (name === 'roundingMethod')
    return t('accounting.settings.roundingMethod.label');
  if (name === 'defaultAgeingRange')
    return t('accounting.settings.ageing.label');
  return exists(`accounting.settings.labels.${name}`)
    ? t(`accounting.settings.labels.${name}`)
    : t(`accounting.settings.fields.${name}`);
}

export function settingsHint(t: Translate, name: string): string {
  if (name === 'taxSource') return t('accounting.settings.taxSource.hint');
  if (name === 'roundingMethod')
    return t('accounting.settings.roundingMethod.hint');
  return t(`accounting.settings.rowHints.${name}`);
}
