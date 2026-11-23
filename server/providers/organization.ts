import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken, type DatabaseConnection } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import { auditServiceToken } from '../audit/service.js';
import {
  RoleUnitLimits,
  roleUnitLimitsToken,
} from '../organization/role-units.js';
import {
  OrganizationService,
  organizationServiceToken,
} from '../organization/service.js';
import {
  deputyUnits,
  headedUnits,
  memberUnitsWithAncestors,
  type OrgSnapshot,
} from '../organization/tree.js';
import { ORG_SUBJECTS } from '../organization/subjects.js';
import { appText } from './audit.js';

/** The settings item of docs/design/organization.md: "Tổ chức" with view and edit (permissions.md, "Đã chốt"). */
export const ORG_SETTINGS = {
  id: 'org.units',
  actions: ['read', 'update'],
} as const;

/** The three subjects a role can be assigned to besides a person; defined in `server/organization/subjects.ts`. */
export { ORG_SUBJECTS };

/** The subject picker of the permission workspace: units by title or code, effective ones first. */
function unitOptions(snapshot: OrgSnapshot, ids?: readonly string[]) {
  const option = (id: string) => {
    const unit = snapshot.units.get(id);
    if (!unit) return undefined;
    const parent = unit.parentId
      ? snapshot.units.get(unit.parentId)
      : undefined;
    return {
      id,
      title: unit.title,
      // A disabled unit keeps its assignments readable and revocable; it says so instead of disappearing.
      description: snapshot.effective.has(id)
        ? (parent?.title ?? undefined)
        : appText('org.subjects.disabled'),
    };
  };
  return (ids ?? [...snapshot.units.keys()])
    .map(option)
    .filter((item): item is NonNullable<typeof item> => item !== undefined);
}

export default class OrganizationProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/organization';
  private readonly releases: (() => void)[] = [];

  override register(): void {
    const container = this.app.container;
    container.singleton(
      organizationServiceToken,
      () =>
        new OrganizationService(
          container.resolve(databaseManagerToken),
          () =>
            container.has(auditServiceToken)
              ? container.resolve(auditServiceToken)
              : undefined,
          () =>
            container.has(userAdministrationServiceToken)
              ? container.resolve(userAdministrationServiceToken)
              : undefined,
          () =>
            container.has(authorizationToken)
              ? container.resolve(authorizationToken).permissionSets
              : undefined,
        ),
    );
    // Roles held "tại đơn vị" (server/organization/role-units.ts): read by the "Cùng đơn vị" scope and the role pages.
    container.singleton(
      roleUnitLimitsToken,
      () =>
        new RoleUnitLimits(container.resolve(databaseManagerToken), () =>
          container.resolve(organizationServiceToken),
        ),
    );
  }

  override async boot(): Promise<void> {
    if (!this.app.container.has(authorizationToken)) return;
    const authz = this.app.container.resolve(authorizationToken);
    const organization = this.app.container.resolve(organizationServiceToken);

    authz.ui.sections.add({
      name: 'erp2.org',
      title: appText('org.permissions.section'),
      parent: 'administration',
    });
    authz.settings.add({
      id: ORG_SETTINGS.id,
      title: appText('org.permissions.units'),
      actions: ORG_SETTINGS.actions.map((name) => ({
        name,
        title: appText(`org.permissions.actions.${name}`),
      })),
    });
    authz.ui.place(
      { type: 'settings', id: ORG_SETTINGS.id },
      { section: 'erp2.org' },
    );

    // Every request recomputes these from the snapshot, so an appointment or a move counts from the next request.
    this.releases.push(
      authz.subjects.add<DatabaseConnection>(ORG_SUBJECTS.unit, {
        resolveFor: async (principal) =>
          principal.type === 'user'
            ? [
                ...memberUnitsWithAncestors(
                  await organization.snapshot(),
                  principal.id,
                ),
              ]
            : [],
        // Protected assignment checks pass their transaction; the version is read through it (perf-database.md, 3a).
        filterActive: async (ids, transaction) => {
          const snapshot = transaction
            ? await organization.snapshotFor(transaction)
            : await organization.snapshot();
          return ids.filter((id) => snapshot.effective.has(id));
        },
        administration: {
          title: appText('org.subjects.unit'),
          selection: {
            type: 'collection',
            list: async ({ search, page, pageSize }) => {
              const snapshot = await organization.snapshot();
              const needle = search?.trim().toLocaleLowerCase('vi');
              const items = unitOptions(snapshot)
                .filter(
                  (item) =>
                    snapshot.effective.has(item.id) &&
                    (!needle ||
                      item.title.toLocaleLowerCase('vi').includes(needle) ||
                      item.id.toLocaleLowerCase('vi').includes(needle)),
                )
                .sort(
                  (a, b) =>
                    a.title.localeCompare(b.title, 'vi') ||
                    a.id.localeCompare(b.id),
                );
              return {
                items: items.slice((page - 1) * pageSize, page * pageSize),
                total: items.length,
              };
            },
            resolve: async (ids) =>
              unitOptions(await organization.snapshot(), ids),
          },
        },
      }),
      authz.subjects.add<DatabaseConnection>(ORG_SUBJECTS.head, {
        resolveFor: async (principal) =>
          principal.type === 'user' &&
          headedUnits(await organization.snapshot(), principal.id).length
            ? ['*']
            : [],
        filterActive: async (ids) => ids.filter((id) => id === '*'),
        administration: {
          title: appText('org.subjects.head'),
          selection: { type: 'fixed', id: '*' },
        },
      }),
      authz.subjects.add<DatabaseConnection>(ORG_SUBJECTS.deputy, {
        resolveFor: async (principal) =>
          principal.type === 'user' &&
          deputyUnits(await organization.snapshot(), principal.id).length
            ? ['*']
            : [],
        filterActive: async (ids) => ids.filter((id) => id === '*'),
        administration: {
          title: appText('org.subjects.deputy'),
          selection: { type: 'fixed', id: '*' },
        },
      }),
    );
  }

  override async shutdown(): Promise<void> {
    for (const release of this.releases.splice(0)) release();
  }
}
