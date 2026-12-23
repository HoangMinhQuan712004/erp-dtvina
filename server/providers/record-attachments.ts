import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import { serverFileRepositoryManagerToken } from '@nocobase/app-plugin-file/server';
import type { Application } from '@nocobase/app-server/application';
import { driveManagerToken } from '@nocobase/app-server/drive';
import { jobExecutorServiceToken } from '@nocobase/app-server/jobs';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken } from '@nocobase/db';
import type { ScheduleExecutor } from '@nocobase/jobs';
import { ServiceProvider } from '@nocobase/service-provider';

import { auditServiceToken } from '../audit/service.js';
import {
  ATTACHMENT_DISK,
  RecordAttachmentService,
  recordAttachmentServiceToken,
} from '../documents/attachments.js';
import { documentServiceToken } from '../documents/service.js';
import { NUMBERING_TIME_ZONE } from '../numbering/service.js';
import {
  CommentFileService,
  commentFileServiceToken,
} from '../record-page/comment-files.js';

/**
 * The files of records (comment files and item pictures): the File plugin's collection and disk, with these services
 * deciding who may add, read and remove them.
 */
export default class RecordAttachmentsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/record-attachments';

  override register(): void {
    const container = this.app.container;
    const app = this.app;
    container.singleton(recordAttachmentServiceToken, () => {
      const logger = container.has(loggingToken)
        ? container.resolve(loggingToken).getLogger('record-attachments')
        : undefined;
      const drive = () => container.resolve(driveManagerToken);
      // The configured default disk (DRIVE_DEFAULT), falling back to the file system disk.
      const diskName = () =>
        app.config.get<{ default?: string }>('drive')?.default || ATTACHMENT_DISK;
      return new RecordAttachmentService({
        database: container.resolve(databaseManagerToken),
        documents: () => container.resolve(documentServiceToken),
        files: () => container.resolve(serverFileRepositoryManagerToken),
        diskName: () => diskName(),
        uploadLimit: () => drive().getUploadLimit(diskName()),
        disk: (name) => drive().use(name),
        deleteObject: (disk, key) => drive().use(disk).delete(key),
        audit: () =>
          container.has(auditServiceToken)
            ? container.resolve(auditServiceToken)
            : undefined,
        users: () =>
          container.has(userAdministrationServiceToken)
            ? container.resolve(userAdministrationServiceToken)
            : undefined,
        basePath: () => app.publicBasePath,
        ...(logger
          ? {
              warn: (bindings: object, message: string) =>
                logger.warn(bindings, message),
            }
          : {}),
      });
    });
    container.singleton(commentFileServiceToken, () => {
      const logger = container.has(loggingToken)
        ? container.resolve(loggingToken).getLogger('comment-files')
        : undefined;
      const drive = () => container.resolve(driveManagerToken);
      const users = () =>
        container.has(userAdministrationServiceToken)
          ? container.resolve(userAdministrationServiceToken)
          : undefined;
      return new CommentFileService({
        database: container.resolve(databaseManagerToken),
        documents: () => container.resolve(documentServiceToken),
        attachments: () => container.resolve(recordAttachmentServiceToken),
        diskName: () =>
          app.config.get<{ default?: string }>('drive')?.default ||
          ATTACHMENT_DISK,
        disk: (name) => drive().use(name),
        basePath: () => app.publicBasePath,
        names: async (ids) => {
          const names = new Map<string, string>();
          const directory = users();
          const unique = [...new Set(ids)];
          if (!directory || !unique.length) return names;
          const page = await directory.list({
            userIds: unique,
            pageSize: unique.length,
            kind: 'all',
          });
          for (const user of page.items) names.set(user.id, user.name);
          return names;
        },
        ...(logger
          ? {
              warn: (bindings: object, message: string) =>
                logger.warn(bindings, message),
            }
          : {}),
      });
    });
  }

  private release?: () => void;

  /** Deleting a document deletes its files (decisions-summary.md #10): rows in the same transaction, objects after. */
  override async boot(): Promise<void> {
    const container = this.app.container;
    if (!container.has(documentServiceToken)) return;
    const attachments = container.resolve(recordAttachmentServiceToken);
    this.release = container
      .resolve(documentServiceToken)
      .onRemoved((tx, record) => attachments.removeAllOf(tx, record));
  }

  private clearJob?: ScheduleExecutor;

  /** Files uploaded and never sent go after a day: one run for the deployment, hourly, harmless when repeated. */
  override async start(): Promise<void> {
    const container = this.app.container;
    if (
      !container.has(jobExecutorServiceToken) ||
      !container.has(documentServiceToken)
    )
      return;
    this.clearJob = container
      .resolve(jobExecutorServiceToken)
      .getScheduleExecutor('erp2.comment-files-clear');
    await this.clearJob.addJob({
      name: 'clear',
      options: { cron: '17 * * * *', tz: NUMBERING_TIME_ZONE },
      payload: {},
      execute: async () => {
        await container.resolve(commentFileServiceToken).clearPending();
      },
    });
    await this.clearJob.setup();
  }

  override async shutdown(): Promise<void> {
    this.release?.();
    this.release = undefined;
    await this.clearJob?.shutdown();
    this.clearJob = undefined;
  }
}
