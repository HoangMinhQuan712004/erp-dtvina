import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { inAppNotificationStoreToken } from '@nocobase/app-plugin-notification-in-app/server';
import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import { approvalServiceToken } from '../approval/service.js';
import { auditServiceToken } from '../audit/service.js';
import type { FeaturesConfig } from '../config/features.js';
import { guardAuthorization } from '../features/authz.js';
import { guardInbox } from '../features/inbox.js';
import { setFeatureGate } from '../features/off-gate.js';
import {
  FeatureError,
  featuresServiceToken,
  FeaturesService,
} from '../features/service.js';
import { useClosedReader } from '../features/short-entry.js';
import { updateSettingsGroup } from '../settings/erp-settings.js';

import { documentRegistryToken } from '../documents/registry.js';
import { appText } from './audit.js';

/** The System settings item of "Phân hệ và tính năng". */
export const FEATURE_SETTINGS = {
  id: 'erp.features',
  actions: ['read', 'update'],
} as const;

/** "Thiết lập hệ thống" (rounding, precision, number format); `accounting.settings` still works for it. */
export const SYSTEM_SETTINGS = {
  id: 'erp.systemSettings',
  actions: ['read', 'update'],
} as const;

/** Switching parts of the application off (docs/design/tat-phan-he.md, .agents/rules/features.md). */
export default class FeaturesProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/features';
  private release: (() => void) | undefined;
  private releaseInbox: (() => void) | undefined;
  private releaseReader: (() => void) | undefined;

  override register(): void {
    const container = this.app.container;
    container.singleton(
      featuresServiceToken,
      () =>
        new FeaturesService({
          database: container.resolve(databaseManagerToken),
          audit: () =>
            container.has(auditServiceToken)
              ? container.resolve(auditServiceToken)
              : undefined,
          ceiling:
            this.app.config.get<FeaturesConfig>('features')?.disabled ?? [],
          registry: container.resolve(documentRegistryToken),
          saveDefaultItemGroup: async (tx, userId, id) => {
            try {
              await updateSettingsGroup(
                tx,
                'stock',
                { itemGroup: id },
                {
                  userId,
                  audit: container.has(auditServiceToken)
                    ? container.resolve(auditServiceToken)
                    : undefined,
                },
              );
            } catch (error) {
              throw new FeatureError(
                'FEATURE_ITEM_GROUP_INVALID',
                error instanceof Error
                  ? error.message
                  : 'This item group cannot be the default.',
              );
            }
          },
        }),
    );
  }

  override boot(): Promise<void> {
    this.releaseReader = useClosedReader((connection) =>
      this.app.container.resolve(featuresServiceToken).closed(connection),
    );
    const container = this.app.container;
    // The writers of the valuation method and of the VAT method ask whether a part is off (server/features/off-gate.ts).
    setFeatureGate(async (tx, key) =>
      (await container.resolve(featuresServiceToken).closed(tx)).has(key),
    );
    if (container.has(inAppNotificationStoreToken))
      this.releaseInbox = guardInbox(
        container.resolve(inAppNotificationStoreToken),
        () => container.resolve(featuresServiceToken).closed(),
        () => container.resolve(databaseManagerToken).connection(),
        container.has(approvalServiceToken)
          ? (userId, taskIds) =>
              container
                .resolve(approvalServiceToken)
                .finishedNotices(userId, taskIds)
          : undefined,
      );
    if (!container.has(authorizationToken)) return Promise.resolve();
    const authz = container.resolve(authorizationToken);
    this.release = guardAuthorization(
      authz,
      () => container.resolve(featuresServiceToken).closed(),
      (compositeId) =>
        compositeId.startsWith('doc.') ? compositeId.slice(4) : undefined,
    );
    authz.ui.sections.add({
      name: 'erp2.features',
      title: appText('features.permissions.section'),
      parent: 'administration',
    });
    for (const [item, title] of [
      [FEATURE_SETTINGS, 'features.permissions.item'],
      [SYSTEM_SETTINGS, 'features.permissions.systemSettings'],
    ] as const) {
      authz.settings.add({
        id: item.id,
        title: appText(title),
        actions: item.actions.map((name) => ({
          name,
          title: appText(`features.permissions.actions.${name}`),
        })),
      });
      authz.ui.place(
        { type: 'settings', id: item.id },
        { section: 'erp2.features' },
      );
    }
    return Promise.resolve();
  }

  override shutdown(): Promise<void> {
    setFeatureGate(undefined);
    this.release?.();
    this.releaseInbox?.();
    this.releaseReader?.();
    return Promise.resolve();
  }
}
