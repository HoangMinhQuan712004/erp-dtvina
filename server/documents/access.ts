import type { AppAuthorization } from '@nocobase/app-plugin-authorization/server';
import { defineRecordAccess } from '@nocobase/authorization/core';
import { buildFilter } from '@nocobase/repository-input';

import type { RoleUnitLimits } from '../organization/role-units.js';
import type { OrganizationService } from '../organization/service.js';
import { scopeUnits, unitsWithin } from '../organization/tree.js';
import { appText } from '../providers/audit.js';
import {
  CATALOG_ACTIONS,
  DOCUMENT_ACTIONS,
  token,
  type DocumentRegistry,
  type DocumentType,
} from './registry.js';

/** The three data scopes of data-scope.md, "Ba phạm vi". Keys are stored in grants, so they never change. */
export const DATA_SCOPES = {
  all: 'erp.all',
  unit: 'erp.unit',
  personal: 'erp.personal',
} as const;
export type DataScopeKey = (typeof DATA_SCOPES)[keyof typeof DATA_SCOPES];

/** The one data scope of every composite action; a role picks one record access for it. */
export const RECORDS_SCOPE = 'records';

/**
 * The params "Cùng đơn vị" carries in a role's grant: the key of the role it belongs to, set by the application when it
 * saves the matrix and never shown to an administrator. The record access resolver is told only the principal, the
 * collection and these params, so this is how it learns which role's "tại đơn vị" limit applies
 * (access-redesign.md, "Gán vai trò tại đơn vị"). A grant without them (saved before, or by the plugin's own
 * administration) is never limited.
 */
export interface UnitScopeParams {
  readonly role: string;
}

/** The stored value of "Cùng đơn vị" for a role: a record access selection naming the role. */
export function unitScopeSelection(role: string) {
  return {
    type: 'recordAccess',
    key: DATA_SCOPES.unit,
    params: { role },
  } as const;
}

/** The role named by "Cùng đơn vị" params, or undefined. */
export function roleOfUnitScope(params: unknown): string | undefined {
  const role = (params as { role?: unknown } | undefined)?.role;
  return typeof role === 'string' && role ? role : undefined;
}

/** Framework columns a role's view reads besides the business fields. The scope arrays never leave the server. */
const DOCUMENT_READ_COLUMNS = [
  'id',
  'number',
  'referenceNo',
  'unitId',
  'ownerId',
  'createdById',
  'updatedById',
  'status',
  // When the document entered its current step (phase 8): the run history sorts by it.
  'statusChangedAt',
  'createdAt',
  'updatedAt',
];
const CATALOG_READ_COLUMNS = [
  'id',
  'code',
  'ownerId',
  'createdById',
  'updatedById',
  'active',
  'createdAt',
  'updatedAt',
];

const documentReadColumns = new WeakMap<DocumentType, readonly string[]>();

/** The framework columns a role's view reads: the common ones and, on a type with an execution part, its progress. */
export function readColumnsOf(type: DocumentType): readonly string[] {
  if (type.kind !== 'document') return CATALOG_READ_COLUMNS;
  const progress = type.processModel.progressColumns;
  if (!progress.length) return DOCUMENT_READ_COLUMNS;
  let columns = documentReadColumns.get(type);
  if (!columns) {
    columns = [...DOCUMENT_READ_COLUMNS, ...progress];
    documentReadColumns.set(type, columns);
  }
  return columns;
}

/**
 * Registers the three record accesses. They apply to every collection (`'*'`) and answer `false` for a collection
 * that is no registered type, so a grant can never reach a table outside the framework through them.
 */
export function registerDataScopes(
  authz: AppAuthorization,
  registry: DocumentRegistry,
  organization: () => OrganizationService,
  /** Roles held "tại đơn vị"; absent (a test building the scopes alone), nothing is limited. */
  limits: () => RoleUnitLimits | undefined = () => undefined,
): (() => void)[] {
  const definitions = [
    defineRecordAccess(DATA_SCOPES.all, (access) =>
      access
        .title(appText('docs.scopes.all'))
        .collections('*')
        .resolver(
          ({ collection }) => registry.forCollection(collection) !== undefined,
        ),
    ),
    defineRecordAccess(DATA_SCOPES.unit, (access) =>
      access
        .title(appText('docs.scopes.unit'))
        .collections('*')
        .resolver(async ({ principal, collection, params }) => {
          const type = registry.forCollection(collection);
          if (type?.kind !== 'document' || principal.type !== 'user')
            return false;
          const snapshot = await organization().snapshot();
          // The role this grant belongs to, held "tại đơn vị": only those units and the ones below them.
          const role = roleOfUnitScope(params);
          const limited = role
            ? await limits()?.limitFor(principal.id, role)
            : null;
          const units = limited
            ? unitsWithin(snapshot, limited)
            : scopeUnits(snapshot, principal.id);
          // No unit means no record; never all of them.
          return units.length
            ? buildFilter((f) =>
                f.or(
                  units.map((unit) =>
                    f.string('scopeUnits').includes(token(unit)),
                  ),
                ),
              )
            : false;
        }),
    ),
    defineRecordAccess(DATA_SCOPES.personal, (access) =>
      access
        .title(appText('docs.scopes.personal'))
        .collections('*')
        .resolver(({ principal, collection }) => {
          const type = registry.forCollection(collection);
          if (!type || principal.type !== 'user') return false;
          const me = principal.id;
          return type.kind === 'document'
            ? buildFilter((f) => f.string('scopeUsers').includes(token(me)))
            : buildFilter((f) =>
                f.or([
                  f.string('createdById').eq(me),
                  f.string('ownerId').eq(me),
                ]),
              );
        }),
    ),
  ];
  const releases: (() => void)[] = [];
  for (const definition of definitions) {
    const registered: unknown = authz.recordAccess.define(definition);
    if (typeof registered === 'function')
      releases.push(registered as () => void);
  }
  return releases;
}

const actionTitle = (type: DocumentType, name: string) => {
  const custom = type.actions.find((action) => action.name === name);
  return custom ? appText(custom.title) : appText(`docs.actions.${name}`);
};

/**
 * The composite `doc.<key>`: the standard actions, the custom ones, and `group.<g>.view` / `group.<g>.edit` per
 * information group. Every action that acts on existing records has one data scope, `records`, offering the scopes of
 * the kind (a catalog has no unit). Information group actions only offer "Tất cả": the group follows the records the
 * person can open (data-scope.md, "Một người giữ nhiều vai trò").
 */
export function compositeOf(type: DocumentType) {
  const collection = {
    type: 'database.collection',
    id: type.collection,
  } as const;
  const options =
    type.kind === 'document'
      ? [DATA_SCOPES.all, DATA_SCOPES.unit, DATA_SCOPES.personal]
      : [DATA_SCOPES.all, DATA_SCOPES.personal];
  const read = [
    ...readColumnsOf(type),
    // The item's picture travels with the item (`ItemThumb`).
    ...(type.key === 'item' ? ['imageFileId'] : []),
    ...type.baseFields,
  ];
  const scoped = (
    title: unknown,
    scopeOptions: readonly string[],
    fallback: string,
  ) => [
    {
      key: RECORDS_SCOPE,
      title,
      options: [...scopeOptions],
      defaultValue: fallback,
    },
  ];
  const standard: readonly string[] =
    type.kind === 'document' ? DOCUMENT_ACTIONS : CATALOG_ACTIONS;
  const recordsTitle = appText(type.title);
  const actions = [
    ...standard,
    ...type.actions.map((action) => action.name),
  ].map((name) => {
    if (name === 'create')
      return {
        name,
        title: actionTitle(type, name),
        grants: [
          {
            resource: collection,
            actions: [
              {
                action: 'create',
                policy: { type: 'database', fields: [...type.baseFields] },
              },
            ],
          },
        ],
      };
    const writes = name === 'update';
    return {
      name,
      title: actionTitle(type, name),
      dataScopes: scoped(recordsTitle, options, DATA_SCOPES.personal),
      grants: [
        {
          resource: collection,
          actions: [
            {
              action: 'read',
              policy: { type: 'database', fields: read },
              scopeKey: RECORDS_SCOPE,
            },
            ...(writes
              ? [
                  {
                    action: 'update',
                    policy: { type: 'database', fields: [...type.baseFields] },
                    scopeKey: RECORDS_SCOPE,
                  },
                ]
              : []),
          ],
        },
      ],
    };
  });
  for (const group of type.fieldGroups)
    for (const level of ['view', 'edit'] as const)
      actions.push({
        name: `group.${group.key}.${level}`,
        title: appText(`docs.groupLevels.${level}`),
        dataScopes: scoped(
          appText(group.title),
          [DATA_SCOPES.all],
          DATA_SCOPES.all,
        ),
        grants: [
          {
            resource: collection,
            actions: [
              {
                action: 'read',
                policy: { type: 'database', fields: [...group.fields] },
                scopeKey: RECORDS_SCOPE,
              },
              ...(level === 'edit'
                ? [
                    {
                      action: 'update',
                      policy: { type: 'database', fields: [...group.fields] },
                      scopeKey: RECORDS_SCOPE,
                    },
                  ]
                : []),
            ],
          },
        ],
      });
  return { name: type.compositeId, title: appText(type.title), actions };
}

export const subsystemSection = (subsystem: string) => `erp2.docs.${subsystem}`;

/** Registers a type with the authorization plugin: its collection, its composite and its place on the role page. */
export function registerDocumentType(
  authz: AppAuthorization,
  type: DocumentType,
): void {
  authz.database.collections.add({
    name: type.collection,
    title: appText(type.title),
  });
  authz.ui.sections.add({
    name: subsystemSection(type.subsystem),
    title: appText(`docs.subsystems.${type.subsystem}`),
    parent: 'business',
    extend: true,
  });
  const reference = authz.compositeResources.define(
    compositeOf(type) as Parameters<
      AppAuthorization['compositeResources']['define']
    >[0],
  );
  authz.ui.place(reference, { section: subsystemSection(type.subsystem) });
}
