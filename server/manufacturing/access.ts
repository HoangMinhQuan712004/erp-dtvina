/**
 * Sản xuất's own `settings` item (docs/design/san-xuat.md, 6): the one row of Thiết lập Sản xuất is read by anyone signed in (the forms
 * follow it) and saved by whoever may update `manufacturing.settings`, books on or off. Same shape as `server/sales/access.ts`.
 * No role holds it until an administrator grants it: it is never seeded, and never given to `authenticated:*`.
 */
export const MANUFACTURING_SETTINGS = {
  id: 'manufacturing.settings',
  actions: ['read', 'update'],
} as const;

export const MANUFACTURING_ITEMS = [
  { ...MANUFACTURING_SETTINGS, title: 'settings' },
] as const;
