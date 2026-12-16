import type { LocalizedText } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useFeatureOff } from '#lib/features';
import { useMemo } from 'react';

import type { AdminItem } from '../data.js';
import type { Catalog, CatalogType } from '../model.js';
import {
  buildModel,
  type MatrixModel,
  type MatrixModule,
  type Texts,
} from './modules.js';

/** The translated texts the model is built with; a new object only when the language changes. */
export function useTexts(): Texts {
  const { t } = useTranslation();
  const noAccounting = useFeatureOff('accounting');
  return useMemo(
    (): Texts => ({
      type: (title) => t(title, { defaultValue: title }),
      action: (type: CatalogType | undefined, name: string) => {
        const own = type?.actions.find((action) => action.name === name)?.title;
        if (own) return t(own, { defaultValue: own });
        // The shared title of a standard action, else the matrix's own name for it, else the action's key.
        return t(
          [`docs.actions.${name}`, `permissionMatrix.columns.full.${name}`],
          { defaultValue: name },
        );
      },
      // Kế toán off: what is left in its group is the catalogs every part borrows (countries, letter heads).
      subsystem: (key) =>
        noAccounting && key === 'accounting'
          ? t('features.sharedCatalogs')
          : t(`docs.subsystems.${key}`, { defaultValue: key }),
      admin: t('permissionMatrix.adminSection'),
      adminText: (value: LocalizedText | undefined) =>
        value === undefined
          ? ''
          : noAccounting && JSON.stringify(value).includes('stockStandardCosts')
            ? t('features.standardCosts')
            : typeof value === 'string'
              ? t(value, { defaultValue: value })
              : t(value.key, {
                  ns: value.ns,
                  defaultValue: value.defaultValue ?? value.key,
                }),
    }),
    [t, noAccounting],
  );
}

// The last model built, kept across mounts: opening the Quyền tab again, or going to another role, mounts the tab anew
// and used to build the 113-module model (translating every title and action) each time. The catalog and the admin
// items are the same objects until they are loaded again, and the language is part of the key.
const lastModels = new WeakMap<
  Catalog,
  {
    readonly adminItems: readonly AdminItem[];
    readonly language: string;
    readonly model: MatrixModel;
  }
>();

export function useMatrixModel(
  catalog: Catalog,
  adminItems: readonly AdminItem[],
): MatrixModel {
  const texts = useTexts();
  const { i18n } = useTranslation();
  const language = i18n.language;
  return useMemo(() => {
    const last = lastModels.get(catalog);
    if (last?.adminItems === adminItems && last.language === language)
      return last.model;
    const model = buildModel(catalog, adminItems, texts);
    lastModels.set(catalog, { adminItems, language, model });
    return model;
  }, [catalog, adminItems, texts, language]);
}

/** The words under the module's name in its DetailDrawer: "Chứng từ của Bán hàng". */
export function useModuleDescription(): (
  module: MatrixModule,
  sectionTitle: string,
) => string {
  const { t } = useTranslation();
  return (module, sectionTitle) =>
    t('permissionMatrix.panel.kind', {
      kind: t(`permissionMatrix.panel.kinds.${module.kind}`),
      section: sectionTitle,
    });
}
