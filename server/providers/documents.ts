import { loggingToken } from '@nocobase/app-server/logging';
import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import { auditServiceToken } from '../audit/service.js';
import {
  registerDataScopes,
  registerDocumentType,
} from '../documents/access.js';
import { DocumentChain } from '../documents/chain.js';
import {
  DocumentRegistry,
  documentRegistryToken,
} from '../documents/registry.js';
import { GlobalSearch, globalSearchToken } from '../documents/global-search.js';
import { DocumentService, documentServiceToken } from '../documents/service.js';
import { documentModule, SETTINGS_SUBSYSTEM } from '../audit/modules.js';
import {
  NumberingService,
  numberingServiceToken,
} from '../numbering/service.js';
import { roleUnitLimitsToken } from '../organization/role-units.js';
import { featuresServiceToken } from '../features/service.js';
import { organizationServiceToken } from '../organization/service.js';
import { processEngineToken } from '../process/engine.js';
import { userDirectoryToken } from '../users/directory.js';
import { appText } from './audit.js';
import { useLotNumbering } from '../stock/lot-numbering.js';

/** The System settings item of document numbering; reading lists patterns, updating changes any of them. */
export const NUMBERING_SETTINGS = {
  id: 'numbering.series',
  actions: ['read', 'update'],
} as const;

/**
 * The document framework (build-plan.md, phase 6). Feature providers add their types to `documentRegistryToken` in
 * their own `register` or `boot`; each type becomes a composite resource `doc.<key>`, an audit object type and a row
 * of the role page, whenever it registers.
 */
export default class DocumentsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/documents';
  private readonly releases: (() => void)[] = [];

  override register(): void {
    const container = this.app.container;
    container.singleton(documentRegistryToken, () => new DocumentRegistry());
    container.singleton(
      documentServiceToken,
      () =>
        new DocumentService(
          container.resolve(databaseManagerToken),
          container.resolve(documentRegistryToken),
          new DocumentChain(container.resolve(documentRegistryToken)),
          () => container.resolve(organizationServiceToken),
          () =>
            container.has(auditServiceToken)
              ? container.resolve(auditServiceToken)
              : undefined,
          () =>
            container.has(userAdministrationServiceToken)
              ? container.resolve(userAdministrationServiceToken)
              : undefined,
          () => container.resolve(numberingServiceToken),
          // The process (phase 8, server/providers/process.ts); absent, documents have no lifecycle.
          () =>
            container.has(processEngineToken)
              ? container.resolve(processEngineToken)
              : undefined,
          // Accent-insensitive person search for the pickers of person fields (server/users/directory.ts).
          () =>
            container.has(userDirectoryToken)
              ? container.resolve(userDirectoryToken)
              : undefined,
          async (connection) =>
            container.has(featuresServiceToken)
              ? container.resolve(featuresServiceToken).closed(connection)
              : { types: new Set<string>(), hiddenFields: {} },
          (type, error) => {
            if (container.has(loggingToken))
              container
                .resolve(loggingToken)
                .getLogger('purchasing')
                .warn(
                  { reason: (error as { reason?: string }).reason },
                  `A ${type} write was refused in the books: ${error.message}`,
                );
          },
        ),
    );
    container.singleton(
      numberingServiceToken,
      () =>
        new NumberingService(
          container.resolve(databaseManagerToken),
          container.resolve(documentRegistryToken),
          () =>
            container.has(auditServiceToken)
              ? container.resolve(auditServiceToken)
              : undefined,
          undefined,
          async () =>
            container.has(featuresServiceToken)
              ? (await container.resolve(featuresServiceToken).closed()).types
              : new Set<string>(),
        ),
    );
    container.singleton(
      globalSearchToken,
      () =>
        new GlobalSearch(
          container.resolve(databaseManagerToken),
          container.resolve(documentRegistryToken),
          () => container.resolve(documentServiceToken),
        ),
    );
  }

  override async boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    // The numbers of lots and serials the stock code makes come from the numbering page (stock/lot-numbering.ts).
    useLotNumbering(container.resolve(numberingServiceToken));
    const audit = container.has(auditServiceToken)
      ? container.resolve(auditServiceToken)
      : undefined;
    if (container.has(authorizationToken)) {
      const authz = container.resolve(authorizationToken);
      this.releases.push(
        ...registerDataScopes(
          authz,
          registry,
          () => container.resolve(organizationServiceToken),
          () =>
            container.has(roleUnitLimitsToken)
              ? container.resolve(roleUnitLimitsToken)
              : undefined,
        ),
      );
      this.releases.push(
        registry.subscribe((type) => registerDocumentType(authz, type)),
      );
      // "Đánh số chứng từ: xem / sửa" (numbering.md, "Quyền"), a System settings item of its own.
      authz.ui.sections.add({
        name: 'erp2.numbering',
        title: appText('numbering.permissions.section'),
        parent: 'administration',
      });
      authz.settings.add({
        id: NUMBERING_SETTINGS.id,
        title: appText(`numbering.permissions.${NUMBERING_SETTINGS.id}`),
        actions: NUMBERING_SETTINGS.actions.map((name) => ({
          name,
          title: appText(`numbering.permissions.actions.${name}`),
        })),
      });
      authz.ui.place(
        { type: 'settings', id: NUMBERING_SETTINGS.id },
        { section: 'erp2.numbering' },
      );
    }
    if (audit)
      this.releases.push(
        registry.subscribe((type) =>
          audit.registerObjectType({
            type: type.key,
            fieldGroups: Object.fromEntries(type.groupOf),
            lineFieldGroups: Object.fromEntries(
              type.lines.map((line) => [
                line.key,
                Object.fromEntries(
                  type.fieldGroups.flatMap((group) =>
                    (group.lines?.[line.key] ?? []).map((field) => [
                      field,
                      group.key,
                    ]),
                  ),
                ),
              ]),
            ),
            // Its rows belong to the type's subsystem and module (audit.md, "Theo phân hệ và module").
            subsystem: type.subsystem,
            module: documentModule(type.key),
          }),
        ),
      );
    audit?.registerObjectType({
      type: 'numbering.series',
      subsystem: SETTINGS_SUBSYSTEM,
      module: 'numbering',
    });
  }

  private stopped = false;

  override ready(): Promise<void> {
    if (process.env.NODE_ENV === 'production')
      void this.app.container
        .resolve(globalSearchToken)
        .warm(() => this.stopped);
    return Promise.resolve();
  }

  override async shutdown(): Promise<void> {
    this.stopped = true;
    for (const release of this.releases.splice(0)) release();
  }
}
