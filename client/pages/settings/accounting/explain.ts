import { useTranslation } from '@nocobase/i18n/client';
import { useCallback } from 'react';

import type { SettingExplanation, Translate } from '#components/settings-form';

import { keyExists } from './row-text.js';

/**
 * The plain-words "Giải thích" of a row (docs/design/accounting-ui.md, "Giải thích bằng lời thường"): the locale keys
 * `accounting.explain.<row>.{use,change,example}`. A default account has no "Đổi thì sao" of its own and takes the common
 * one, `accounting.explain.accountChange`.
 */
export function explanationOf(
  t: Translate,
  exists: (key: string) => boolean,
  name: string,
): SettingExplanation | undefined {
  const base = `accounting.explain.${name}`;
  if (!exists(`${base}.use`)) return undefined;
  return {
    use: t(`${base}.use`),
    change: exists(`${base}.change`)
      ? t(`${base}.change`)
      : t('accounting.explain.accountChange'),
    example: t(`${base}.example`),
  };
}

/** `explanationOf` for a component. */
export function useExplain(): (name: string) => SettingExplanation | undefined {
  const { t } = useTranslation();
  return useCallback((name) => explanationOf(t, keyExists(t), name), [t]);
}
