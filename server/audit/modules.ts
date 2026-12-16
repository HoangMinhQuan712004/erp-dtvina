/**
 * Which subsystem and module an audit row belongs to (docs/design/audit.md, "Theo phân hệ và module"; build-plan.md,
 * phase 6j). Decided when the row is written and stored with it, so a filter by module is an index range.
 *
 * - A document or catalog: the subsystem of its type, the module `doc.<type key>`.
 * - Administration: the subsystem `settings`, the module of the System settings card it happened in.
 * - Sign-in, sign-out, passwords and sessions: `settings` › `accounts` (Tài khoản và đăng nhập).
 *
 * The same rules, written out again, fill in older rows in `database/main/migrations/202611211500_audit_v2.ts`; change
 * them here and a new migration is needed for rows already written.
 */

export const SETTINGS_SUBSYSTEM = 'settings';

/** The System settings modules audit rows can belong to, in the order the module picker lists them. */
export const SETTINGS_MODULES = [
  'accounts',
  'users',
  'permissions',
  'organization',
  'numbering',
  'process',
  'audit',
  // Excel import and export settings (phase 12); an export or import of a type stays in that type's module.
  'excel',
  // Background jobs administration (System settings › Việc nền, jobs-redis plugin).
  'jobs',
  // Notification switches, words, tests and retries (System settings › Thông báo).
  'notifications',
  // The company, Accounts Settings and the chart loader (System settings › Kế toán).
  'accounting',
  // Print templates and print settings (System settings › Mẫu in); a print of a record stays in that type's module.
  'print',
  // Parts of the application switched on and off (System settings › Phân hệ và chức năng).
  'features',
] as const;
export type SettingsModule = (typeof SETTINGS_MODULES)[number];

/** A document type's module key. */
export const documentModule = (typeKey: string): string => `doc.${typeKey}`;

export interface AuditPlace {
  readonly subsystem: string | null;
  readonly module: string | null;
}

/** Route prefixes of a refused API call (`objectType` route, `objectId` "GET /api/…"). */
const ROUTE_MODULES: readonly (readonly [string, SettingsModule])[] = [
  ['/api/audit', 'audit'],
  ['/api/erp/permissions', 'permissions'],
  ['/api/authorization', 'permissions'],
  ['/api/org', 'organization'],
  ['/api/numbering', 'numbering'],
  ['/api/process', 'process'],
  ['/api/approvals', 'process'],
  ['/api/erp/users', 'users'],
  ['/api/users', 'users'],
  ['/api/auth', 'accounts'],
  ['/api/backgroundJobs', 'jobs'],
  ['/api/notificationSettings', 'notifications'],
  ['/api/accounting', 'accounting'],
  ['/api/print', 'print'],
  ['/api/features', 'features'],
];

const settings = (module: SettingsModule): AuditPlace => ({
  subsystem: SETTINGS_SUBSYSTEM,
  module,
});

export function classifyAudit(
  action: string,
  objectType: string | null | undefined,
  objectId: string | null | undefined,
  /** The place an object type declared (document types do); undefined for the others. */
  declared: (objectType: string) => AuditPlace | undefined,
): AuditPlace {
  if (action.startsWith('auth.')) return settings('accounts');
  if (
    action.startsWith('permission.') ||
    objectType === 'role' ||
    objectType === 'authorization'
  )
    return settings('permissions');
  if (action.startsWith('features.')) return settings('features');
  if (action.startsWith('org.') || objectType === 'orgUnit')
    return settings('organization');
  if (action.startsWith('numbering.') || objectType === 'numbering.series')
    return settings('numbering');
  // Saving parameters and running a follow-up again (phase 8); the steps of documents stay in their type's module.
  if (action.startsWith('process.') || objectType === 'process.parameters')
    return settings('process');
  // Approval flows and delegations (phase 9); decisions on a document stay in its type's module.
  if (objectType === 'approval.flow' || objectType === 'approval.delegation')
    return settings('process');
  if (action.startsWith('audit.') || objectType === 'audit.retention')
    return settings('audit');
  if (action.startsWith('jobs.') || objectType === 'jobs.backend')
    return settings('jobs');
  if (
    action.startsWith('notification.') ||
    objectType === 'notification.settings'
  )
    return settings('notifications');
  if (objectType?.startsWith('accounting.')) return settings('accounting');
  const place = objectType ? declared(objectType) : undefined;
  if (place?.module) return place;
  if (objectType === 'apiKey') return settings('accounts');
  if (objectType === 'user') return settings('users');
  if (objectType === 'route') {
    const path = (objectId ?? '').split(' ')[1] ?? '';
    const found = ROUTE_MODULES.find(
      ([prefix]) => path === prefix || path.startsWith(`${prefix}/`),
    );
    return found ? settings(found[1]) : { subsystem: null, module: null };
  }
  return { subsystem: null, module: null };
}

/** No accents, "đ" as "d", lower case; LIKE wildcards and `|` become spaces, so a search word never holds one. */
export function normalizeAuditSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|%_\s]+/gu, ' ')
    .trim();
}
