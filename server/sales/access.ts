/**
 * Bán hàng's own `settings` items (docs/design/ban-hang-tron-ven.md, "Đã hẹn với chủ"), so that it works with Kế toán off,
 * where the accounting items are refused to everyone. Who held the matching accounting item was given these
 * (`202612230200_sales_own_settings`). Same shape as `server/purchasing/access.ts`.
 */
export const SALES_REPORTS = {
  id: 'sales.reports',
  actions: ['view'],
} as const;

export const SALES_SETTINGS = {
  id: 'sales.settings',
  actions: ['read', 'update'],
} as const;

export const SALES_ITEMS = [
  { ...SALES_SETTINGS, title: 'settings' },
  { ...SALES_REPORTS, title: 'reports' },
] as const;
