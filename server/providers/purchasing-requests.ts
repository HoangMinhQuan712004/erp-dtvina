import type { Application } from '@nocobase/app-server/application';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken } from '@nocobase/db';
import { notificationServiceToken } from '@nocobase/app-plugin-notification/server';
import { webPushServiceToken } from '@nocobase/app-plugin-notification-web-push/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { accountingServiceToken } from '../accounting/service.js';
import { approvalServiceToken } from '../approval/service.js';
import { noticeOutboxToken } from '../approval/outbox.js';
import { documentRegistryToken } from '../documents/registry.js';
import {
  documentServiceToken,
  type DocumentCaller,
} from '../documents/service.js';
import { unlessOff } from '../features/jobs.js';
import { NUMBERING_TIME_ZONE } from '../numbering/service.js';
import { purchasingDeps } from '../purchasing/deps.js';
import { runReorder } from '../purchasing/reorder.js';
import {
  ReorderNotices,
  type ReorderKind,
  type ReorderNotice,
} from '../purchasing/reorder-notify.js';
import { requestRules, requestStep } from '../purchasing/request.js';
import {
  MATERIAL_REQUEST,
  materialRequestType,
} from '../purchasing/request-types.js';
import { readSettingsGroup } from '../settings/erp-settings.js';
import { userDirectoryToken } from '../users/directory.js';
// The kinds themselves are declared with the others of System settings › Thông báo (providers/notification-settings.ts).

/** Who the requests of the night are made by: no person, so no grant of a person is used. */
export const REORDER_ACTOR = 'system';

/**
 * Registers Yêu cầu vật tư (dot-3, mục 1) with the nightly reorder (mục 2.4) and what it tells people. Before the stock
 * provider: the stock entry and the purchase order name the request as the document they are made from.
 */
export default class PurchasingRequestsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/purchasing-requests';
  private readonly releases: (() => void)[] = [];
  private schedule?: ScheduleExecutor;

  override async boot(): Promise<void> {
    const container = this.app.container;
    const registry = container.resolve(documentRegistryToken);
    const documents = container.resolve(documentServiceToken);
    this.releases.push(
      registry.add(materialRequestType(requestStep)),
      documents.useRules(
        MATERIAL_REQUEST,
        requestRules(purchasingDeps(container)),
      ),
    );
    if (container.has(noticeOutboxToken)) {
      const notices = this.notices();
      this.releases.push(
        container
          .resolve(noticeOutboxToken)
          .register('reorder', (rows) =>
            notices.deliver(rows as unknown as readonly ReorderNotice[]),
          ),
      );
    }
  }

  override async start(): Promise<void> {
    const container = this.app.container;
    if (!container.has(jobExecutorServiceToken)) return;
    const logger = container.has(loggingToken)
      ? container.resolve(loggingToken).getLogger('purchasing')
      : undefined;
    const notices = this.notices();
    const deps = {
      connection: () => container.resolve(databaseManagerToken).connection(),
      documents: () => container.resolve(documentServiceToken),
      caller: () => this.callerOf(REORDER_ACTOR),
      closed: purchasingDeps(container).closed,
      ...(logger
        ? {
            logger: {
              warn: (bindings: object, message: string) =>
                logger.warn(bindings, message),
            },
          }
        : {}),
    };
    this.schedule = container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('erp2.purchasing-requests');
    // Every minute: the run itself does nothing until the set time of a day it has not done yet.
    await this.schedule.addJob({
      name: 'reorder',
      options: { cron: '* * * * *', tz: NUMBERING_TIME_ZONE },
      payload: {},
      execute: unlessOff(container, 'reorder', async () => {
        const result = await runReorder(deps);
        await notices.announceFailures(result.failures);
        // Also what an earlier run made and could not tell of.
        await notices.announceCreated();
      }),
    });
    await this.schedule.setup();
  }

  override async shutdown(): Promise<void> {
    await this.schedule?.shutdown();
    for (const release of this.releases.splice(0).reverse()) release();
  }

  private callerOf(userId: string): DocumentCaller {
    return {
      userId,
      authz: this.app.container
        .resolve(authorizationToken)
        .for({ principal: { type: 'user', id: userId } }),
    };
  }

  private async recipients(kind: ReorderKind): Promise<string[]> {
    const container = this.app.container;
    if (!container.has(userDirectoryToken)) return [];
    const people = (await container.resolve(userDirectoryToken).people())
      .filter((person) => !person.disabled)
      .map((person) => person.id);
    const connection = container.resolve(databaseManagerToken).connection();
    const role =
      kind === 'created'
        ? (await readSettingsGroup(connection, 'stock')).reorderNotifyRole
        : null;
    const documents = container.resolve(documentServiceToken);
    const out: string[] = [];
    for (const userId of people) {
      const may =
        typeof role === 'string' && role
          ? await container
              .resolve(accountingServiceToken)
              .holdsRole(userId, role)
          : kind === 'created'
            ? (await documents.roleScope(
                this.callerOf(userId),
                documents.type(MATERIAL_REQUEST),
                'submit',
              )) !== false
            : await this.callerOf(userId).authz.can({
                resource: { type: 'settings', id: 'stock.settings' },
                action: 'update',
              });
      if (may) out.push(userId);
    }
    return out;
  }

  private notices(): ReorderNotices {
    const container = this.app.container;
    const identity = this.app.config.get<{
      publicBasePath?: string;
      publicOrigin?: string;
    }>('app');
    return new ReorderNotices({
      connection: () => container.resolve(databaseManagerToken).connection(),
      outbox: () =>
        container.has(noticeOutboxToken)
          ? container.resolve(noticeOutboxToken)
          : undefined,
      recipients: (kind) => this.recipients(kind),
      notifier: () => container.resolve(approvalServiceToken).notifier,
      notifications: () =>
        container.has(notificationServiceToken)
          ? container.resolve(notificationServiceToken)
          : undefined,
      emailsOf: async (ids) => {
        const out = new Map<string, string>();
        if (!container.has(userAdministrationServiceToken)) return out;
        const users = container.resolve(userAdministrationServiceToken);
        for (let at = 0; at < ids.length; at += 100) {
          const page = await users.list({
            userIds: ids.slice(at, at + 100),
            pageSize: 100,
            kind: 'person',
          });
          for (const user of page.items)
            if (user.email && !user.disabledAt) out.set(user.id, user.email);
        }
        return out;
      },
      devicesOf: async (userId) => {
        if (!container.has(webPushServiceToken)) return [];
        const devices = await container
          .resolve(webPushServiceToken)
          .subscriptions.forUser(userId)
          .catch(() => []);
        return devices.filter((device) => device.enabled);
      },
      basePath: identity?.publicBasePath ?? '',
      ...(identity?.publicOrigin
        ? { publicOrigin: identity.publicOrigin }
        : {}),
    });
  }
}
