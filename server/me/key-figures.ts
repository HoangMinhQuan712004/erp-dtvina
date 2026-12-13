import type {
  GrantablePermissions,
  KeyPermissionGrant,
  KeyPermissions,
} from '@nocobase/app-plugin-api-keys/server';
import type { DatabaseManager } from '@nocobase/db';

/**
 * Refusals of the caller's own API keys, and the one permission that would have let each through (M5 of
 * ca-nhan-v4/ghi-chu.md).
 *
 * A refused request of a key is a row `access.denied` in the audit trail carrying the key's id, the route template and,
 * since 2026-12-13, the real path (`changes.details.path`). The path of a document route names the document type, so
 * the permission it lacked is worked out from it: `GET` reads, `POST …/records` creates, `PUT`/`PATCH …/records/:id`
 * updates, `DELETE` deletes, `POST …/transitions/:name` and `POST …/<verb>` use the action of that name. Only a permission
 * the caller's own `grantable()` list contains is offered, so the suggestion never exceeds what the person holds. A
 * route that is not a document route gets no suggestion, only the count.
 */
export const DENIAL_DAYS = 7;
const DAY_MS = 86_400_000;
const DOCUMENT_PATH = /^\/api\/documents\/([^/]+)\/(.*)$/u;

export interface DenialSuggestion {
  readonly resource: { readonly type: string; readonly id: string };
  readonly action: string;
}

export interface DenialFigure {
  readonly keyId: string;
  readonly keyName: string | null;
  /** `POST /documents/:type/records`: the route as the trail names it. */
  readonly route: string;
  readonly count: number;
  readonly lastAt: string;
  /** The permission to add, or null when none can be told or the caller does not hold it. */
  readonly suggestion: DenialSuggestion | null;
}

const lower = (value: string) => value.toLowerCase();

/** The permission a refused `method path` lacked, among those the caller may give; undefined when unknown. */
export function suggestionFor(
  method: string,
  path: string,
  grantable: Pick<GrantablePermissions, 'grants'>,
): DenialSuggestion | undefined {
  const match = DOCUMENT_PATH.exec(path.split('?')[0] ?? '');
  if (!match) return undefined;
  const type = decodeURIComponent(match[1]);
  const rest = match[2].split('/').filter(Boolean);
  const verb = lower(method);
  const candidates: string[] = [];
  if (rest[0] === 'records') {
    const tail = rest.slice(2);
    if (tail[0] === 'transitions' && tail[1]) candidates.push(tail[1]);
    else if (tail[0] && verb === 'post') candidates.push(tail[0]);
    else if (verb === 'get') candidates.push('read', 'view');
    else if (verb === 'post') candidates.push('create');
    else if (verb === 'put' || verb === 'patch')
      candidates.push('update', 'edit');
    else if (verb === 'delete') candidates.push('delete');
  } else if (verb === 'get') candidates.push('read', 'view');
  else if (verb === 'post' && rest[0] === 'draft') candidates.push('create');
  const resource = grantable.grants.find(
    (grant) =>
      grant.resource.id === `doc.${type}` ||
      grant.resource.id === type ||
      grant.resource.id.endsWith(`.${type}`),
  );
  if (!resource) return undefined;
  for (const candidate of candidates) {
    const action = resource.actions.find(
      (entry) => entry.action === candidate && entry.humanOnly === null,
    );
    if (action)
      return {
        resource: { type: resource.resource.type, id: resource.resource.id },
        action: action.action,
      };
  }
  return undefined;
}

/** `permissions` with one more action; the same permissions when it is already there. */
export function withAction(
  permissions: KeyPermissions,
  suggestion: DenialSuggestion,
): KeyPermissions {
  const grants: KeyPermissionGrant[] = permissions.grants.map((grant) => ({
    resource: grant.resource,
    actions: [...grant.actions],
  }));
  const same = (grant: KeyPermissionGrant) =>
    grant.resource.type === suggestion.resource.type &&
    grant.resource.id === suggestion.resource.id;
  const found = grants.find(same);
  if (!found)
    grants.push({
      resource: suggestion.resource,
      actions: [{ action: suggestion.action }],
    });
  else if (!found.actions.some((entry) => entry.action === suggestion.action))
    grants[grants.indexOf(found)] = {
      resource: found.resource,
      actions: [...found.actions, { action: suggestion.action }],
    };
  return { ...permissions, grants };
}

interface DenialRow {
  apiKeyId: string;
  objectId: string | null;
  occurredAt: unknown;
  changes: unknown;
}

const pathOf = (changes: unknown): string | undefined => {
  let value = changes;
  if (typeof value === 'string')
    try {
      value = JSON.parse(value);
    } catch {
      return undefined;
    }
  const details = (value as { details?: { path?: unknown } } | null)?.details;
  return typeof details?.path === 'string' ? details.path : undefined;
};

export class KeyFigures {
  constructor(
    private readonly database: DatabaseManager,
    private readonly clock: () => number = Date.now,
  ) {}

  /** Refusals of the last 7 days of keys owned by `userId`, most refused first. Another person's keys are never read. */
  async denials(
    userId: string,
    grantable: Pick<GrantablePermissions, 'grants'>,
  ): Promise<DenialFigure[]> {
    const query = this.database.connection().query;
    const keys = await query
      .selectFrom('apikey')
      .select(['id', 'name'])
      .where('referenceId', '=', userId)
      .execute<{ id: string; name: string | null }>();
    if (!keys.length) return [];
    const rows = await query
      .selectFrom('auditEvents')
      .select(['apiKeyId', 'objectId', 'occurredAt', 'changes'])
      .where('action', '=', 'access.denied')
      .where(
        'apiKeyId',
        'in',
        keys.map((key) => key.id),
      )
      .where('occurredAt', '>=', new Date(this.clock() - DENIAL_DAYS * DAY_MS))
      .orderBy('occurredAt', 'desc')
      .limit(2000)
      .execute<DenialRow>();
    const names = new Map(keys.map((key) => [key.id, key.name]));
    const groups = new Map<
      string,
      { row: DenialRow; count: number; path: string | undefined }
    >();
    for (const row of rows) {
      const id = `${row.apiKeyId}|${row.objectId ?? ''}|${pathOf(row.changes) ?? ''}`;
      const group = groups.get(id);
      if (group) group.count += 1;
      else groups.set(id, { row, count: 1, path: pathOf(row.changes) });
    }
    return [...groups.values()]
      .map(({ row, count, path }): DenialFigure => {
        const route = row.objectId ?? '';
        const method = route.split(' ')[0] ?? '';
        const suggestion = path
          ? suggestionFor(method, path, grantable)
          : undefined;
        return {
          keyId: row.apiKeyId,
          keyName: names.get(row.apiKeyId) ?? null,
          route,
          count,
          lastAt: (row.occurredAt instanceof Date
            ? row.occurredAt
            : new Date(String(row.occurredAt))
          ).toISOString(),
          suggestion: suggestion ?? null,
        };
      })
      .sort((a, b) => b.count - a.count || b.lastAt.localeCompare(a.lastAt));
  }
}
