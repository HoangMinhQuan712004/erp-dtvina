import type { Tone } from '#components/tone';

/**
 * The identity tone of each System settings module, by the route name of its group (a module with tabs) or of its
 * page (docs/design/visual-language.md, "Phân hệ và module hiện có"). Two modules next to each other never share a
 * tone. `SettingsModulePage` reads it, so a module's header tile takes its tone without each page passing one; the
 * settings home and the rail may read it too. A module that is not listed keeps the neutral `slate`.
 *
 * Add a module here when it is registered, and write its tone into the doc's table.
 */
export const SETTINGS_MODULE_TONES: Readonly<Record<string, Tone>> = {
  settingsUsers: 'blue',
  settingsPermissions: 'violet',
  settingsOrganization: 'teal',
  auditManagement: 'amber',
  databaseExplorer: 'cyan',
  // Notifications: the module, or its template page when it is registered on its own.
  notificationManagement: 'green',
  // Application change (approval.md, "Giao diện: chi tiết"): Quy trình, lime like its rail cell.
  processManagement: 'lime',
  // System settings → Việc nền (docs/design/redis-plugins.md).
  backgroundJobs: 'violet',
  // System settings → Kế toán (.agents/rules/accounting.md).
  accountingSettings: 'green',
  // Định dạng số, and the settings of Bán hàng, Mua hàng and Kho.
  generalSystemSettings: 'blue',
  generalSellingSettings: 'orange',
  generalBuyingSettings: 'blue',
  generalStockSettings: 'teal',
  generalManufacturingSettings: 'amber',
  manufacturingFixedOverheads: 'amber',
  // The Công ty card of System settings, a shortcut to a tab of Kế toán.
  accountingCompany: 'green',
  // System settings → Mẫu in (.agents/rules/print.md).
  printAdmin: 'rose',
};

/** The tone of the first listed route name, or `undefined` when none is a known module. */
export function settingsModuleTone(
  ...names: readonly (string | undefined)[]
): Tone | undefined {
  for (const name of names)
    if (name && name in SETTINGS_MODULE_TONES)
      return SETTINGS_MODULE_TONES[name];
  return undefined;
}
