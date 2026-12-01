import { useTranslation } from '@nocobase/i18n/client';

/** The title of a voucher type that may be reposted (`accounting.repostScreen.types.<type>`), else the key itself. */
export function useVoucherTypeTitle(): (type: string) => string {
  const { t } = useTranslation();
  return (type) =>
    t(`accounting.repostScreen.types.${type}`, {
      // The types the repost screen does not name (asset, assetRepair…) read as the title of their own document.
      defaultValue: t(`accounting.${type}.title`, { defaultValue: type }),
    });
}
