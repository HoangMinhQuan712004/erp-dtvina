/**
 * Mua hàng's own `settings` items (docs/design/mua-hang-fields/dot-0-nen.md 2.4), so that it works with Kế toán off, where
 * the accounting items are refused to everyone. Who held the matching accounting item was given these
 * (`202612170200_purchasing_own_settings`).
 */
export const PURCHASING_REPORTS = {
  id: 'purchasing.reports',
  actions: ['view'],
} as const;

export const PURCHASING_RECONCILIATION = {
  id: 'purchasing.reconciliation',
  actions: ['reconcile', 'unreconcile'],
} as const;

export const PURCHASING_SETTINGS = {
  id: 'purchasing.settings',
  actions: ['read', 'update'],
} as const;

export const PURCHASING_ITEMS = [
  { ...PURCHASING_SETTINGS, title: 'settings' },
  { ...PURCHASING_REPORTS, title: 'reports' },
  { ...PURCHASING_RECONCILIATION, title: 'reconciliation' },
] as const;
