import type { DatabaseConnection } from '@nocobase/db';
import type {
  UserInvitation,
  UserRoleValue,
} from '@nocobase/app-plugin-users/server';

/**
 * The invitation list of the Users page (2026-11-21, docs/design/build-decisions.md "Mời người dùng"): the Users
 * plugin's own list (pending and expired, newest first) plus the invitations closed lately (accepted or revoked),
 * which the plugin keeps in its table but does not list. Reading only; every change goes through the plugin's routes.
 *
 * Dependency to watch on plugin upgrades: the Users plugin's `userInvitations` table (`status`, `sendError`,
 * `acceptedUserId`, `acceptedAt`, `updatedAt`). Never write it from the application.
 */
export type InvitationStatus = 'pending' | 'expired' | 'accepted' | 'revoked';
/** `sent`: the email went out; `failed`: the last send failed; `notSent`: link only, or a send still unknown. */
export type InvitationDelivery = 'sent' | 'failed' | 'notSent';

export interface InvitationRow {
  readonly id: string;
  readonly email: string;
  readonly status: InvitationStatus;
  readonly invitedBy: { readonly id: string; readonly name: string };
  readonly roleScopes: Readonly<Record<string, UserRoleValue>>;
  /** Created by another plugin's domain (it attached data): its link is that domain's to hand out. */
  readonly external: boolean;
  readonly delivery: InvitationDelivery;
  readonly sentAt: string | null;
  readonly expiresAt: string;
  readonly createdAt: string;
  readonly locale: string | null;
  readonly acceptedAt: string | null;
  readonly acceptedUser: { readonly id: string; readonly name: string } | null;
  /** When an accepted or revoked invitation closed; null while it is open. */
  readonly closedAt: string | null;
}

/** How far back closed invitations are listed, and at most how many. */
export const CLOSED_DAYS = 90;
export const CLOSED_LIMIT = 200;

const TABLE = 'userInvitations';

const iso = (value: unknown): string | null => {
  if (value === null || value === undefined || value === '') return null;
  if (
    !(value instanceof Date) &&
    typeof value !== 'string' &&
    typeof value !== 'number'
  )
    return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};
const json = <T>(value: unknown, fallback: T): T => {
  if (typeof value !== 'string') return (value as T) ?? fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
};
const isEmpty = (value: unknown) =>
  !value || typeof value !== 'object' || Object.keys(value).length === 0;

async function namesOf(
  connection: DatabaseConnection,
  ids: readonly string[],
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const unique = [...new Set(ids.filter(Boolean))];
  for (let index = 0; index < unique.length; index += 500) {
    const rows = await connection.query
      .selectFrom('user')
      .select(['id', 'name'])
      .where('id', 'in', unique.slice(index, index + 500))
      .execute<{ id: string; name: string }>();
    for (const row of rows) names.set(row.id, row.name);
  }
  return names;
}

export async function listInvitationHistory(
  connection: DatabaseConnection,
  open: readonly UserInvitation[],
  now = new Date(),
): Promise<InvitationRow[]> {
  // The plugin's view leaves out the delivery error; one query reads it for the open rows.
  const failed = new Set<string>();
  const ids = open.map((row) => row.id);
  for (let index = 0; index < ids.length; index += 500) {
    const rows = await connection.query
      .selectFrom(TABLE)
      .select(['id', 'sendError'])
      .where('id', 'in', ids.slice(index, index + 500))
      .execute<{ id: string; sendError: string | null }>();
    for (const row of rows) if (row.sendError) failed.add(row.id);
  }
  const openRows: InvitationRow[] = open.map((row) => ({
    id: row.id,
    email: row.email,
    status: row.status,
    invitedBy: row.invitedBy,
    roleScopes: row.roleScopes,
    external: !isEmpty(row.data),
    delivery: row.sentAt ? 'sent' : failed.has(row.id) ? 'failed' : 'notSent',
    sentAt: iso(row.sentAt),
    expiresAt: iso(row.expiresAt) ?? row.expiresAt,
    createdAt: iso(row.createdAt) ?? row.createdAt,
    locale: row.locale,
    acceptedAt: null,
    acceptedUser: null,
    closedAt: null,
  }));

  const since = new Date(now.getTime() - CLOSED_DAYS * 24 * 60 * 60 * 1000);
  const closed = await connection.query
    .selectFrom(TABLE)
    .select([
      'id',
      'email',
      'status',
      'invitedById',
      'roleScopes',
      'data',
      'sentAt',
      'sendError',
      'expiresAt',
      'createdAt',
      'updatedAt',
      'locale',
      'acceptedUserId',
      'acceptedAt',
    ])
    .where('status', 'in', ['accepted', 'revoked'])
    .where('updatedAt', '>=', since)
    .orderBy('updatedAt', 'desc')
    .limit(CLOSED_LIMIT)
    .execute<{
      id: string;
      email: string;
      status: 'accepted' | 'revoked';
      invitedById: string;
      roleScopes: unknown;
      data: unknown;
      sentAt: unknown;
      sendError: string | null;
      expiresAt: unknown;
      createdAt: unknown;
      updatedAt: unknown;
      locale: string | null;
      acceptedUserId: string | null;
      acceptedAt: unknown;
    }>();
  const names = await namesOf(
    connection,
    closed.flatMap((row) => [row.invitedById, row.acceptedUserId ?? '']),
  );
  const closedRows: InvitationRow[] = closed.map((row) => ({
    id: row.id,
    email: row.email,
    status: row.status,
    invitedBy: {
      id: row.invitedById,
      name: names.get(row.invitedById) ?? row.invitedById,
    },
    roleScopes: json<Record<string, UserRoleValue>>(row.roleScopes, {}),
    external: !isEmpty(json<unknown>(row.data, {})),
    delivery: row.sentAt ? 'sent' : row.sendError ? 'failed' : 'notSent',
    sentAt: iso(row.sentAt),
    expiresAt: iso(row.expiresAt) ?? String(row.expiresAt),
    createdAt: iso(row.createdAt) ?? String(row.createdAt),
    locale: row.locale ?? null,
    acceptedAt: iso(row.acceptedAt),
    acceptedUser: row.acceptedUserId
      ? {
          id: row.acceptedUserId,
          name: names.get(row.acceptedUserId) ?? row.acceptedUserId,
        }
      : null,
    closedAt: iso(row.status === 'accepted' ? row.acceptedAt : row.updatedAt),
  }));
  return [...openRows, ...closedRows];
}

/** The roles one invitation gives the account made on acceptance; empty when there is no such invitation. */
export async function invitationRoleScopes(
  connection: DatabaseConnection,
  id: string,
): Promise<Readonly<Record<string, UserRoleValue>>> {
  const row = await connection.query
    .selectFrom(TABLE)
    .select(['roleScopes'])
    .where('id', '=', id)
    .executeTakeFirst<{ roleScopes: unknown }>();
  return json<Record<string, UserRoleValue>>(row?.roleScopes, {});
}
