/**
 * Sản xuất's own `settings` item (docs/design/san-xuat.md, 6): the one row of Thiết lập Sản xuất is read by anyone signed in (the forms
 * follow it) and saved by whoever may update `manufacturing.settings`, books on or off. Same shape as `server/sales/access.ts`.
 * No role holds it until an administrator grants it: it is never seeded, and never given to `authenticated:*`.
 */
export const MANUFACTURING_SETTINGS = {
  id: 'manufacturing.settings',
  actions: ['read', 'update'],
} as const;

/**
 * The cost centres and the accounts of the 627 family marked as fixed overhead for the period costing (dot-6-gia-thanh-ky.md, "Chi phí chung
 * cố định không phân bổ"): read by the people who run the costing, changed by the ones the item is given to. Never seeded.
 */
export const MANUFACTURING_FIXED_OVERHEADS = {
  id: 'manufacturing.fixedOverheads',
  actions: ['read', 'update'],
} as const;

export const MANUFACTURING_ITEMS = [
  { ...MANUFACTURING_SETTINGS, title: 'settings' },
  { ...MANUFACTURING_FIXED_OVERHEADS, title: 'fixedOverheads' },
] as const;
