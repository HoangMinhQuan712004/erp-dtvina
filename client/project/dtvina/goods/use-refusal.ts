import { useTranslation } from '@nocobase/i18n/client';
import { useCallback } from 'react';

import { refusalData } from '#lib/refusal-metadata';

import type { useFormProblems } from '../../../pages/catalogs/errors.js';
import type { CatalogDraft } from '../../../pages/catalogs/form-model.js';
import type { SlipKind } from './kinds.js';
import { splitProblems } from './model.js';

const QTY = /^lines\.items\.\d+\.qty$/u;

/**
 * What the server refused, by where the slip says it. The core's form calls a quantity over the order "not a valid value"; here it
 * says so, and how much may still move when the server told (`assertOrderWaits`, the allowance of the settings included).
 */
export function useRefusal(
  kind: SlipKind,
  server: ReturnType<typeof useFormProblems>['server'],
): (error: unknown, draft: CatalogDraft) => ReturnType<typeof splitProblems> {
  const { t, i18n } = useTranslation();
  const { language } = i18n;
  return useCallback(
    (error, draft) => {
      const problems = server(error, draft);
      if (
        (error as { reason?: string } | null)?.reason === 'QUANTITY_EXCEEDED'
      ) {
        const { left } = refusalData(error);
        const said = [
          t('dtvGoods.form.overOrder'),
          ...(typeof left === 'number'
            ? [
                t(`dtvGoods.form.${kind.out ? 'mayIssue' : 'mayReceive'}`, {
                  left: new Intl.NumberFormat(language, {
                    maximumFractionDigits: 6,
                  }).format(left),
                }),
              ]
            : []),
        ].join(' ');
        for (const path of Object.keys(problems))
          if (QTY.test(path)) problems[path] = said;
      }
      return splitProblems(kind, problems);
    },
    [kind, language, server, t],
  );
}
