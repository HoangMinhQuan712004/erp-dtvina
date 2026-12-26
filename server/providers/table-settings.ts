import type { Application } from '@nocobase/app-server/application';
import { databaseManagerToken, type DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  ServiceProvider,
  type ServiceToken,
} from '@nocobase/service-provider';
import { z } from 'zod';

/** A column id as `DataTable` derives it, and a table id such as `settings.users`. */
const columnId = z.string().min(1).max(100);
export const TABLE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/u;

/**
 * What a person changed about one table (docs/design/table.md). Every part is optional: a column the settings do not
 * mention keeps what the code declares. Sorting stays in the URL and is not part of it.
 */
export const TableSettings = z
  .object({
    order: z.array(columnId).max(200).optional(),
    widths: z.record(columnId, z.number().int().min(64).max(2000)).optional(),
    hidden: z.array(columnId).max(200).optional(),
    pinned: z.array(columnId).max(200).optional(),
    // Saved filters of a list (docs/design/accounting-ui.md, "Lưu và chọn lại"): a name for a query string of the list's
    // URL (tab, toggles, conditions), the person's own, at most 20.
    views: z
      .array(
        z
          .object({
            id: z.string().min(1).max(40),
            name: z.string().trim().min(1).max(60),
            query: z.string().max(4000),
          })
          .strict(),
      )
      .max(20)
      .optional(),
    // A drawer's width and full-size mode, kept under the table id `drawer.<key>` (docs/design/drawer.md, "Co giãn"
    // item 6): the same per-person store as a table's columns.
    drawer: z
      .object({
        width: z.number().int().min(1).max(4000).optional(),
        expanded: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
export type TableSettings = z.infer<typeof TableSettings>;

const TABLE = 'userTableSettings';

export class TableSettingsService {
  constructor(private readonly database: DatabaseManager) {}

  async get(userId: string, tableId: string): Promise<TableSettings | null> {
    const row = await this.database
      .connection()
      .query.selectFrom(TABLE)
      .select('config')
      .where('userId', '=', userId)
      .where('tableId', '=', tableId)
      .executeTakeFirst<{ config: unknown }>();
    if (!row) return null;
    const config: unknown =
      typeof row.config === 'string' ? JSON.parse(row.config) : row.config;
    // Settings written by an older shape are dropped rather than failing the page.
    const parsed = TableSettings.safeParse(config);
    return parsed.success ? parsed.data : null;
  }

  /** Every table and drawer the person changed, by table id (the client reads them once per session). */
  async all(userId: string): Promise<Record<string, TableSettings>> {
    const rows = await this.database
      .connection()
      .query.selectFrom(TABLE)
      .select(['tableId', 'config'])
      .where('userId', '=', userId)
      .limit(1000)
      .execute<{ tableId: string; config: unknown }>();
    const saved: Record<string, TableSettings> = {};
    for (const row of rows) {
      const parsed = TableSettings.safeParse(
        typeof row.config === 'string' ? JSON.parse(row.config) : row.config,
      );
      if (parsed.success) saved[row.tableId] = parsed.data;
    }
    return saved;
  }

  /** Replaces the person's settings of the table in one statement pair inside a transaction. */
  async set(
    userId: string,
    tableId: string,
    config: TableSettings,
  ): Promise<void> {
    await this.database.connection().transaction(async (transaction) => {
      const values = { config: JSON.stringify(config), updatedAt: new Date() };
      const updated = await transaction.query
        .updateTable(TABLE)
        .set(values)
        .where('userId', '=', userId)
        .where('tableId', '=', tableId)
        .execute();
      if (!updated.updatedCount)
        await transaction.query
          .insertInto(TABLE)
          .values({ userId, tableId, ...values })
          .execute();
    });
  }

  async reset(userId: string, tableId: string): Promise<void> {
    await this.database
      .connection()
      .query.deleteFrom(TABLE)
      .where('userId', '=', userId)
      .where('tableId', '=', tableId)
      .execute();
  }
}

export const tableSettingsServiceToken: ServiceToken<TableSettingsService> =
  createServiceToken<TableSettingsService>('erp2.tableSettings');

/** Per-person column settings of every `DataTable`. */
export default class TableSettingsProvider extends ServiceProvider<Application> {
  readonly name = 'erp2/table-settings';

  override register(): void {
    this.app.container.singleton(
      tableSettingsServiceToken,
      (container) =>
        new TableSettingsService(container.resolve(databaseManagerToken)),
    );
  }
}
