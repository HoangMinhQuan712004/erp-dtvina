import { ApiClientError } from '@nocobase/app-client';
import type { UserRoleValue } from '@nocobase/app-plugin-users/client/user-client';

import type { DocumentStatus } from '#components/document-status';

/**
 * Invitations on the Users page (2026-11-21, docs/design/build-decisions.md "Mời người dùng"). The list is the
 * application's `GET /erp/users/invitations` (open ones from the Users plugin plus the ones closed in the last 90
 * days); sending, resending and revoking are the plugin's own routes through `UsersClient`.
 */
export type InvitationStatus = 'pending' | 'expired' | 'accepted' | 'revoked';
export type InvitationDelivery = 'sent' | 'failed' | 'notSent';

export interface InvitationRow {
  readonly id: string;
  readonly email: string;
  readonly status: InvitationStatus;
  readonly invitedBy: { readonly id: string; readonly name: string };
  readonly roleScopes: Readonly<Record<string, UserRoleValue>>;
  readonly external: boolean;
  readonly delivery: InvitationDelivery;
  readonly sentAt: string | null;
  readonly expiresAt: string;
  readonly createdAt: string;
  readonly locale: string | null;
  readonly acceptedAt: string | null;
  readonly acceptedUser: { readonly id: string; readonly name: string } | null;
  readonly closedAt: string | null;
}

export const INVITATION_STATUSES: readonly InvitationStatus[] = [
  'pending',
  'expired',
  'accepted',
  'revoked',
];

/**
 * Each state in its own bright colour from the status palette (docs/design/table.md, item 4), by meaning: waiting
 * is the yellow of "Đang duyệt", expired (needs a resend) the orange of "Bị trả lại", accepted the green of
 * "Hoàn tất", revoked the red of "Đã huỷ".
 */
export const INVITATION_STATUS_COLOUR: Record<
  InvitationStatus,
  DocumentStatus
> = {
  pending: 'review',
  expired: 'returned',
  accepted: 'completed',
  revoked: 'cancelled',
};

/** Plugin refusals the invitation screens explain in words (`userAdmin.invitations.errors.<REASON>`). */
const KNOWN = new Set([
  'INVITATION_CLOSED',
  'INVITATION_NOT_FOUND',
  'INVITATION_LINK_FORBIDDEN',
  'INVALID_INVITATION',
]);

export function invitationRefusalKey(error: unknown): string | undefined {
  return error instanceof ApiClientError &&
    error.reason &&
    KNOWN.has(error.reason)
    ? `userAdmin.invitations.errors.${error.reason}`
    : undefined;
}

/** The roles of an invitation in one scope, as a list. */
export function invitationRoles(
  row: Pick<InvitationRow, 'roleScopes'>,
  scope = 'app',
): string[] {
  const value = row.roleScopes[scope];
  if (value === undefined) return [];
  return typeof value === 'string' ? (value ? [value] : []) : [...value];
}

/**
 * Only the original inviter gets a link back, and only for an invitation the Users page itself created (the
 * plugin's rule); a new link replaces the old one.
 */
export function canTakeLink(row: InvitationRow, selfId: string | undefined) {
  return row.status === 'pending' || row.status === 'expired'
    ? Boolean(selfId) && row.invitedBy.id === selfId && !row.external
    : false;
}

/** Rows of one state, or every row; `counts` for the figures above the list. */
export function countByStatus(rows: readonly InvitationRow[]) {
  const counts: Record<InvitationStatus, number> = {
    pending: 0,
    expired: 0,
    accepted: 0,
    revoked: 0,
  };
  for (const row of rows) counts[row.status] += 1;
  return counts;
}
