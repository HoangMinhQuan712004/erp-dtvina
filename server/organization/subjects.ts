/**
 * The three subjects a role can be assigned to besides a person (organization.md, "Phân quyền theo tổ chức"). The
 * provider registers them with the authorization plugin; the organisation module reads them to tell how a person holds
 * a role (server/organization/role-units.ts), so they live here rather than in the provider.
 */
export const ORG_SUBJECTS = {
  unit: 'org.unit',
  head: 'org.head',
  deputy: 'org.deputy',
} as const;
