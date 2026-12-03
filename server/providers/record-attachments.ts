import { userAdministrationServiceToken } from '@nocobase/app-plugin-authentication/server';
import { serverFileRepositoryManagerToken } from '@nocobase/app-plugin-file/server';
import type { Application } from '@nocobase/app-server/application';
import { driveManagerToken } from '@nocobase/app-server/drive';
import { loggingToken } from '@nocobase/app-server/logging';
import { databaseManagerToken } from '@nocobase/db';
import { ServiceProvider } from '@nocobase/service-provider';

import { auditServiceToken } from '../audit/service.js';
import {
  ATTACHMENT_DISK,
  RecordAttachmentService,
  recordAttachmentServiceToken,
} from '../documents/attachments.js';
import { documentServiceToken } from '../documents/service.js';

/**
 * Record attachments (record-page.md, "Tệp đính kèm dùng plugin File sẵn có"; build-plan.md, phase 11): the File
 * plugin stores the bytes and the metadata row, this service decides who may list, download, add and remove them.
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

  override async shutdown(): Promise<void> {
    this.release?.();
    this.release = undefined;
  }
}
