import type { LocalizedText } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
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
      subsystem: (key) => t(`docs.subsystems.${key}`, { defaultValue: key }),
      admin: t('permissionMatrix.adminSection'),
      adminText: (value: LocalizedText | undefined) =>
        value === undefined
          ? ''
          : typeof value === 'string'
            ? t(value, { defaultValue: value })
            : t(value.key, {
                ns: value.ns,
                defaultValue: value.defaultValue ?? value.key,
              }),
    }),
    [t],
  );
}

export function useMatrixModel(
  catalog: Catalog,
  adminItems: readonly AdminItem[],
): MatrixModel {
  const texts = useTexts();
  return useMemo(
    () => buildModel(catalog, adminItems, texts),
    [catalog, adminItems, texts],
  );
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
