import { authenticationToken } from '@nocobase/app-plugin-authentication';
import {
  authorizationToken,
  type AuthorizationContext,
} from '@nocobase/app-plugin-authorization/server';
import { requireSettings } from '@nocobase/app-plugin-authorization/server/extension';
import {
  FILE_STORAGE_PAGE,
  serverFileRepositoryManagerToken,
} from '@nocobase/app-plugin-file/server';
import type { Application } from '@nocobase/app-server/application';
import {
  ApiError,
  apiErrorResponse,
  apiValidator,
  dataResponse,
  defineApiRoutes,
  describeRoute,
  type AppApiRouteContribution,
} from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import { Hono, type Context } from 'hono';
import type { Knex } from 'knex';
import { z } from 'zod';

import { apiKeyUsageOf } from '../security/api-key-usage.js';
import { readDatabaseFacts } from '../system-status/metrics.js';
import { SampleStore } from '../system-status/samples.js';

const authzOf = (context: Context) =>
  (context.var as unknown as { authz: AuthorizationContext }).authz;

const DAY = 86_400_000;
export const FILE_FIGURE_DAYS = 7;

const FileFiguresSchema = z
  .object({
    days: z.number().int(),
    since: z.string().meta({ description: 'Start of the window (ISO).' }),
    usages: z
      .record(
        z.string(),
        z.object({ files: z.number().int(), bytes: z.number() }).nullable(),
      )
      .meta({
        description:
          'Per feature that stores files (its id in `GET /api/file/storage`): the files and bytes added inside the window. Null when the feature could not be counted.',
      }),
  })
  .meta({ ref: 'TechnicalFileFigures' });

interface DynamicExpressions {
  fn: {
    countAll(): { as(name: string): unknown };
    sum(column: string): { as(name: string): unknown };
  };
}
interface DynamicQuery {
  selectFrom(table: string): {
    select(fn: (eb: DynamicExpressions) => unknown[]): {
      where(
        column: string,
        operator: string,
        value: Date,
      ): { execute<T>(): Promise<T[]> };
    };
  };
}

const KEY_DAYS = 7;
const KeyFiguresSchema = z
  .object({
    days: z.number().int(),
    keys: z
      .record(
        z.string(),
        z.object({
          days: z.array(z.number()).meta({
            description: 'Calls per day, today first, `days` entries.',
          }),
          total: z.number(),
        }),
      )
      .meta({
        description:
          'Per system key (its `id` in `GET /api/systemApiKeys`): the calls it made. An id that is not a system key is left out.',
      }),
  })
  .meta({ ref: 'TechnicalApiKeyFigures' });
const KeyQuery = z
  .object({
    ids: z
      .string()
      .min(1)
      .max(4000)
      .transform((value) => [
        ...new Set(
          value
            .split(',')
            .map((id) => id.trim())
            .filter(Boolean),
        ),
      ])
      .pipe(z.array(z.string().max(64)).min(1).max(100)),
  })
  .strict();

/** The grant of the Database Explorer page (`DATABASE_EXPLORER_ACCESS` of its client entry, which a server file cannot import). */
const DATABASE_EXPLORER_PAGE = {
  resource: { type: 'page', id: 'database-explorer' },
  action: 'access',
} as const;
const DB_TOP_TABLES = 12;
const BIG_TABLE_ROWS = 1000;

const DatabaseFiguresSchema = z
  .object({
    dialect: z.string(),
    version: z.string().nullable(),
    sizeBytes: z.number().nullable(),
    tableCount: z.number().int(),
    bigTables: z
      .number()
      .int()
      .nullable()
      .meta({ description: `Tables with more than ${BIG_TABLE_ROWS} rows.` }),
    connections: z
      .object({
        used: z.number().int(),
        max: z.number().int(),
        peakToday: z.number().int().nullable(),
      })
      .nullable()
      .meta({
        description:
          "PostgreSQL only. `peakToday` is the highest of today's five minute samples, not of every moment.",
      }),
    growth: z.object({ bytes: z.number(), days: z.number() }).nullable().meta({
      description:
        'How much the database grew over the days the recorded sizes cover (up to seven); null before two samples exist.',
    }),
    tables: z
      .array(
        z.object({
          name: z.string().meta({ description: 'The physical table name.' }),
          rows: z.number().nullable(),
          bytes: z.number().nullable(),
        }),
      )
      .meta({
        description: `The ${DB_TOP_TABLES} biggest tables, biggest first.`,
      }),
  })
  .meta({ ref: 'TechnicalDatabaseFigures' });

interface TableFigure {
  name: string;
  rows: number | null;
  bytes: number | null;
}

/** Every table with its rows and size. PostgreSQL's row count is the planner's estimate (`reltuples`), which is what a list may afford. */
async function readTables(
  dialect: string,
  knex: Knex,
): Promise<{ tables: TableFigure[]; version: string | null }> {
  if (dialect === 'postgres') {
    const found = (await knex.raw(
      `SELECT c.relname AS name, pg_total_relation_size(c.oid)::bigint AS bytes,
              GREATEST(c.reltuples, 0)::bigint AS rows
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relkind IN ('r', 'p') AND n.nspname = current_schema()`,
    )) as unknown as {
      rows: { name: string; bytes: string; rows: string }[];
    };
    const version = (await knex.raw('SHOW server_version')) as unknown as {
      rows: { server_version: string }[];
    };
    return {
      tables: found.rows.map((row) => ({
        name: row.name,
        rows: Number(row.rows),
        bytes: Number(row.bytes),
      })),
      version: version.rows[0]?.server_version?.split(' ')[0] ?? null,
    };
  }
  if (dialect === 'sqlite') {
    const names = (await knex.raw(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
    )) as unknown as { name: string }[];
    // `dbstat` is a compile-time option of SQLite: without it a table has rows and no size, never a made-up one.
    const sizes = await Promise.resolve(
      knex.raw('SELECT name, SUM(pgsize) AS bytes FROM dbstat GROUP BY name'),
    ).then(
      (pages) =>
        new Map(
          (pages as unknown as { name: string; bytes: number }[]).map((row) => [
            row.name,
            Number(row.bytes),
          ]),
        ),
      () => new Map<string, number>(),
    );
    const tables: TableFigure[] = [];
    for (const { name } of names) {
      const counted = (await knex(name).count({ n: '*' })) as unknown as {
        n: number | string;
      }[];
      tables.push({
        name,
        rows: Number(counted[0]?.n ?? 0),
        bytes: sizes.get(name) ?? null,
      });
    }
    const version = (await knex.raw(
      'SELECT sqlite_version() AS v',
    )) as unknown as { v: string }[];
    return { tables, version: version[0]?.v ?? null };
  }
  return { tables: [], version: null };
}

type Counted = { files: number | string; bytes: number | string | null };

/**
 * Figures the System status tabs show and the plugins do not answer (docs/design/vong-3-day-dan.md, principle 19; the
 * numbers listed in storage/ui-workflow/vong-3/tinh-trang-ai/v3/ghi-chu.md). Every route here is read-only and is
 * read with the permission of the page it feeds.
 *
 * `/api/technicalFigures/files`: how much each file feature stored in the last seven days (the "+186 files in 7 days"
 * under the totals of Lưu trữ tệp). One aggregate per feature, in parallel; one that fails leaves the rest.
 */
export const technicalFiguresRoutes: AppApiRouteContribution<Application> =
  defineApiRoutes((app) => {
    const router = new Hono();
    const auth = app.container.resolve(authenticationToken);
    const authz = app.container.resolve(authorizationToken);
    router.use('/technicalFigures/*', auth.required(), authz.middleware());

    router.get(
      '/technicalFigures/files',
      async (context, next) => {
        if (!(await authzOf(context).can(FILE_STORAGE_PAGE)))
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'FILE_STORAGE_ACCESS_REQUIRED',
            domain: 'technicalFigures',
            message: 'File storage access is required.',
          });
        await next();
      },
      describeRoute({
        tags: ['System status'],
        summary: 'Files stored in the last seven days, per feature',
        description:
          'Read with the permission of the file storage page. Counts the file records created inside the window and sums their size.',
        operationId: 'technicalFiguresFilesGet',
        responses: {
          '200': dataResponse(FileFiguresSchema),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
        },
      }),
      async (context) => {
        const manager = app.container.has(serverFileRepositoryManagerToken)
          ? app.container.resolve(serverFileRepositoryManagerToken)
          : undefined;
        const database = app.container.resolve(databaseManagerToken);
        const since = new Date(Date.now() - FILE_FIGURE_DAYS * DAY);
        const usages = manager?.describeUsages() ?? [];
        const counted = await Promise.allSettled(
          usages.map(async (usage) => {
            const query = database.connection(
              usage.connection ?? undefined,
            ).query;
            // The table of a feature is only known by name here, so the typed query builder is read through the few
            // calls this count makes.
            const rows = await (query as unknown as DynamicQuery)
              .selectFrom(usage.collection)
              .select((eb) => [
                eb.fn.countAll().as('files'),
                eb.fn.sum('size').as('bytes'),
              ])
              .where('createdAt', '>=', since)
              .execute<Counted>();
            const row = rows[0];
            return {
              files: Number(row?.files ?? 0),
              bytes: Number(row?.bytes ?? 0),
            };
          }),
        );
        const result: Record<string, { files: number; bytes: number } | null> =
          {};
        usages.forEach((usage, index) => {
          const one = counted[index];
          result[usage.id] = one.status === 'fulfilled' ? one.value : null;
        });
        return context.json({
          data: {
            days: FILE_FIGURE_DAYS,
            since: since.toISOString(),
            usages: result,
          },
        });
      },
    );

    router.get(
      '/technicalFigures/apiKeys',
      async (context, next) => {
        try {
          await requireSettings(authzOf(context), 'apiKeys', 'read');
        } catch {
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'API_KEYS_ACCESS_REQUIRED',
            domain: 'technicalFigures',
            message: 'API key access is required.',
          });
        }
        await next();
      },
      describeRoute({
        tags: ['System status'],
        summary: 'Calls the system API keys made in the last seven days',
        description:
          'Read with the permission to see API keys. Query `ids`: up to 100 key ids, comma separated; ids that are not system keys are left out. Each entry has `days` (today first) and `total`, from the per-day counter of calls (never a row per call).',
        operationId: 'technicalFiguresApiKeysGet',
        responses: {
          '200': dataResponse(KeyFiguresSchema),
          '400': apiErrorResponse(400),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
        },
      }),
      apiValidator('query', KeyQuery),
      async (context) => {
        const { ids } = context.req.valid('query');
        const database = app.container.resolve(databaseManagerToken);
        const systemKeys = await database
          .connection()
          .query.selectFrom('apiKeySystemKeys')
          .select(['keyId'])
          .where('keyId', 'in', ids)
          .execute<{ keyId: string }>();
        // A week of bars is a figure, not data: a counter that cannot be read (Redis not connected yet, with the
        // offline queue off) shows zeros instead of failing the page that asked with 500 (UI audit 2026-12-13).
        const counted = await apiKeyUsageOf(app)
          .counts(
            systemKeys.map((row) => row.keyId),
            KEY_DAYS,
          )
          .catch(() =>
            Object.fromEntries(
              systemKeys.map((row) => [
                row.keyId,
                Array.from({ length: KEY_DAYS }, () => 0),
              ]),
            ),
          );
        return context.json({
          data: {
            days: KEY_DAYS,
            keys: Object.fromEntries(
              Object.entries(counted).map(([id, days]) => [
                id,
                { days, total: days.reduce((sum, n) => sum + n, 0) },
              ]),
            ),
          },
        });
      },
    );

    router.get(
      '/technicalFigures/database',
      async (context, next) => {
        if (!(await authzOf(context).can(DATABASE_EXPLORER_PAGE)))
          throw new ApiError({
            status: 'PERMISSION_DENIED',
            reason: 'DATABASE_EXPLORER_ACCESS_REQUIRED',
            domain: 'technicalFigures',
            message: 'Database Explorer access is required.',
          });
        await next();
      },
      describeRoute({
        tags: ['System status'],
        summary: 'Size, tables and connections of the main database',
        description:
          'Read with the permission of the Database Explorer page. Sizes and counts only; no row of any table is read. The biggest tables come with their physical names, which the page matches to the collections `GET /api/databaseExplorer` lists.',
        operationId: 'technicalFiguresDatabaseGet',
        responses: {
          '200': dataResponse(DatabaseFiguresSchema),
          '401': apiErrorResponse(401),
          '403': apiErrorResponse(403),
        },
      }),
      async (context) => {
        const database = app.container.resolve(databaseManagerToken);
        const connection = database.connection();
        const knex = await connection.client<Knex>();
        const [facts, found] = await Promise.all([
          readDatabaseFacts(connection),
          readTables(connection.dialect, knex),
        ]);
        const ranked = [...found.tables].sort(
          (a, b) =>
            (b.bytes ?? -1) - (a.bytes ?? -1) || (b.rows ?? 0) - (a.rows ?? 0),
        );
        // The sizes the five minute job recorded: the growth is the first and the last of them, over the days they cover.
        const now = Date.now();
        const store = new SampleStore(database);
        const [sizes, peaks] = await Promise.all([
          store.rows(['dbSize'], now - 7 * DAY, now),
          store.rows(
            ['dbConnections'],
            new Date(new Date(now).setUTCHours(0, 0, 0, 0)).getTime(),
            now,
          ),
        ]);
        const ordered = sizes.sort((a, b) => a.at - b.at);
        const first = ordered[0];
        const last = ordered.at(-1);
        const growth =
          first && last && last.at > first.at
            ? {
                bytes: (last.value - first.value) * 1024 ** 2,
                days: (last.at - first.at) / DAY,
              }
            : null;
        const max = facts.connectionsMax;
        const peakPercent = peaks.length
          ? Math.max(...peaks.map((row) => row.value))
          : undefined;
        return context.json({
          data: {
            dialect: connection.dialect,
            version: found.version,
            sizeBytes: facts.sizeMb * 1024 ** 2,
            tableCount: found.tables.length,
            bigTables: found.tables.filter(
              (table) => (table.rows ?? 0) > BIG_TABLE_ROWS,
            ).length,
            connections:
              facts.connectionsUsed !== undefined && max
                ? {
                    used: facts.connectionsUsed,
                    max,
                    peakToday:
                      peakPercent === undefined
                        ? null
                        : Math.max(
                            facts.connectionsUsed,
                            Math.round((peakPercent / 100) * max),
                          ),
                  }
                : null,
            growth,
            tables: ranked.slice(0, DB_TOP_TABLES),
          },
        });
      },
    );

    return router;
  });
