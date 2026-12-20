/**
 * Tài sản's own `settings` item (docs/design/tai-san-khong-ke-toan.md, 3.3), so that its two reports open with Kế toán off, where
 * `accounting.reports` is refused to everyone. Who held `accounting.reports` was given it (`202612220150_assets_own_fields`).
 */
export const ASSETS_REPORTS = {
  id: 'assets.reports',
  actions: ['view'],
} as const;

export const ASSETS_ITEMS = [{ ...ASSETS_REPORTS, title: 'reports' }] as const;
