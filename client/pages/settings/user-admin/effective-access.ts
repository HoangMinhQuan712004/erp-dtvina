import type {
  AssignmentVia,
  DataScope,
  GroupLevel,
  RoleMatrix,
  Title,
  UnitRef,
} from '../permissions/model.js';

/** `GET /api/erp/permissions/users/:userId/effective`: every role a person holds and what it adds up to. */
export interface Effective {
  readonly userId: string;
  readonly name: string;
  readonly position: 'head' | 'deputy' | 'staff' | null;
  readonly primaryUnit: { id: string; title: string } | null;
  readonly unrestricted: boolean;
  readonly roles: readonly {
    key: string;
    title: Title;
    description: string | null;
    unrestricted: boolean;
    via: readonly AssignmentVia[];
    /** The units "Cùng đơn vị" is narrowed to in effect; null when not limited. */
    unitLimit?: readonly UnitRef[] | null;
  }[];
  readonly documents: readonly {
    type: string;
    actions: readonly {
      name: string;
      scope: DataScope | null;
      roles: string[];
    }[];
    groups: readonly { key: string; level: GroupLevel; roles: string[] }[];
  }[];
  readonly admin: readonly {
    resource: { type: string; id: string };
    actions: { name: string; roles: string[] }[];
  }[];
}

const SCOPE_RANK: Readonly<Record<DataScope, number>> = {
  'erp.personal': 1,
  'erp.unit': 2,
  'erp.all': 3,
};

/**
 * A person's effective access as one matrix, for the matrix's read-only Tổng quan (roles-page-ui.md, mục 4, "Người
 * dùng theo khuôn"): every action a document type grants through any role, the widest scope among them, each
 * information group at the level the server merged, and every administration item.
 */
export function effectiveMatrix(
  person: Pick<Effective, 'documents' | 'admin'>,
): RoleMatrix {
  return {
    documents: Object.fromEntries(
      person.documents.map((doc) => [
        doc.type,
        {
          actions: doc.actions.map((item) => item.name),
          scope: doc.actions.reduce<DataScope | null>(
            (widest, item) =>
              item.scope &&
              (!widest || SCOPE_RANK[item.scope] > SCOPE_RANK[widest])
                ? item.scope
                : widest,
            null,
          ),
          groups: Object.fromEntries(
            doc.groups.map((group) => [group.key, group.level]),
          ),
        },
      ]),
    ),
    admin: person.admin.map((item) => ({
      resource: item.resource,
      actions: item.actions.map((entry) => entry.name),
    })),
  };
}

/**
 * The role keys a module's access comes from ("từ vai trò …"), by the matrix's module keys (`doc:<type>`,
 * `admin:<type>:<id>`); a bare key is read as a document type.
 */
export function effectiveSources(
  person: Pick<Effective, 'documents' | 'admin'>,
): (moduleKey: string) => readonly string[] {
  const byModule = new Map<string, Set<string>>();
  const put = (key: string, roles: readonly string[]) => {
    const set = byModule.get(key) ?? new Set<string>();
    for (const role of roles) set.add(role);
    byModule.set(key, set);
  };
  for (const doc of person.documents) {
    for (const item of doc.actions) put(`doc:${doc.type}`, item.roles);
    for (const group of doc.groups) put(`doc:${doc.type}`, group.roles);
  }
  for (const item of person.admin)
    for (const entry of item.actions)
      put(`admin:${item.resource.type}:${item.resource.id}`, entry.roles);
  return (moduleKey) => {
    const key =
      moduleKey.startsWith('doc:') || moduleKey.startsWith('admin:')
        ? moduleKey
        : `doc:${moduleKey}`;
    return [...(byModule.get(key) ?? [])];
  };
}
