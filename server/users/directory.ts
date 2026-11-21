import type { DatabaseConnection, DatabaseManager } from '@nocobase/db';
import {
  createServiceToken,
  type ServiceToken,
} from '@nocobase/service-provider';

import { normalizeSearch, searchWords } from '../documents/search.js';
import { memoizePerRequest } from '../telemetry/request-store.js';
import { collator } from './sorted-list.js';

/**
 * Accent- and case-insensitive search over people (UX review 2026-11-21, F6): "tran thi", "Tran Thi" and "Trần Thị"
 * find the same person, "đ" matches "d". The Users plugin searches with `LIKE` on the stored text, which keeps accents
 * on every database, and its package is not this application's to edit; so the application keeps its own index.
 *
 * The index is every person's id, name, username, email and status, without accents, in memory: about 200 bytes a
 * person, 2 MB for 10 000. It is rebuilt only when the `user` table changed, which one aggregate query per request
 * tells (row count, disabled and deleted counts, latest change times); a search then filters in memory and hands the
 * matching ids to the plugin's own list (`userIds`), so the records, their shape and the plugin's rules stay the
 * plugin's. Measured in `tests/server/user-search.test.ts`.
 *
 * Dependency to watch on plugin upgrades: the `user` table's `name`, `username`, `email`, `kind`, `disabledAt`,
 * `deletedAt` and `updatedAt` columns (Authentication plugin), as in `sorted-list.ts`.
 */
export interface DirectoryPerson {
  readonly id: string;
  readonly name: string;
  readonly username: string | null;
  readonly email: string;
  readonly disabled: boolean;
  /** `name username email` without accents, lower case. */
  readonly text: string;
}

interface Index {
  readonly stamp: string;
  readonly people: readonly DirectoryPerson[];
}

export interface DirectoryMatch {
  readonly status?: 'enabled' | 'disabled';
  /** Ids to leave out, such as the members already in a unit. */
  readonly exclude?: ReadonlySet<string>;
  /** Only these ids (a role filter already resolved); empty matches nobody. */
  readonly within?: readonly string[];
}

const USER = 'user';

export class UserDirectory {
  private index?: Index;
  private loading?: Promise<Index>;

  constructor(private readonly database: DatabaseManager) {}

  /** What changes whenever a person is added, renamed, disabled, enabled or deleted. */
  private async stampOf(connection: DatabaseConnection): Promise<string> {
    const row = await connection.query
      .selectFrom(USER)
      .select((eb) => [
        eb.fn.countAll().as('n'),
        eb.fn.count(`${USER}.disabledAt`).as('disabled'),
        eb.fn.count(`${USER}.deletedAt`).as('deleted'),
        eb.fn.max(`${USER}.updatedAt`).as('updated'),
        eb.fn.max(`${USER}.disabledAt`).as('lastDisabled'),
        eb.fn.max(`${USER}.deletedAt`).as('lastDeleted'),
      ])
      .executeTakeFirst<Record<string, unknown>>();
    const text = (value: unknown) =>
      value instanceof Date
        ? value.toISOString()
        : typeof value === 'string' ||
            typeof value === 'number' ||
            typeof value === 'bigint'
          ? String(value)
          : '';
    return [
      'n',
      'disabled',
      'deleted',
      'updated',
      'lastDisabled',
      'lastDeleted',
    ]
      .map((key) => text(row?.[key]))
      .join('|');
  }

  private async load(stamp: string): Promise<Index> {
    const rows = await this.database
      .connection()
      .query.selectFrom(USER)
      .select(['id', 'name', 'username', 'email', 'disabledAt'])
      .where(`${USER}.deletedAt`, 'is', null)
      .where(`${USER}.kind`, '=', 'person')
      .execute<{
        id: string;
        name: string;
        username: string | null;
        email: string;
        disabledAt: unknown;
      }>();
    return {
      stamp,
      people: rows.map((row) => ({
        id: row.id,
        name: row.name,
        username: row.username ?? null,
        email: row.email,
        disabled: row.disabledAt !== null && row.disabledAt !== undefined,
        text: normalizeSearch(`${row.name} ${row.username ?? ''} ${row.email}`),
      })),
    };
  }

  /** The current index: one stamp query per request, a reload only after the table changed. */
  people(): Promise<readonly DirectoryPerson[]> {
    return memoizePerRequest('erp2.users.directory', async () => {
      const stamp = await this.stampOf(this.database.connection());
      if (this.index?.stamp === stamp) return this.index.people;
      // Concurrent requests after a change share one reload.
      if (!this.loading)
        this.loading = this.load(stamp).finally(() => {
          this.loading = undefined;
        });
      const index = await this.loading;
      this.index = index;
      return index.people;
    });
  }

  /**
   * People every word of `search` is contained in (name, username or email, ignoring accents and case), in name
   * order. Undefined when `search` has no word, meaning "no search": the caller lists everyone its own way.
   */
  async match(
    search: string | undefined,
    options: DirectoryMatch = {},
  ): Promise<DirectoryPerson[] | undefined> {
    const words = searchWords(search);
    if (!words.length) return undefined;
    const within = options.within ? new Set(options.within) : undefined;
    return (await this.people())
      .filter(
        (person) =>
          (!options.status ||
            (options.status === 'disabled') === person.disabled) &&
          (!within || within.has(person.id)) &&
          !options.exclude?.has(person.id) &&
          words.every((word) => person.text.includes(word)),
      )
      .sort(
        (a, b) => collator.compare(a.name, b.name) || a.id.localeCompare(b.id),
      );
  }

  /** One page of people for a picker: enabled by default, by name, with the given ids left out. */
  async options(input: {
    readonly search?: string;
    readonly includeDisabled?: boolean;
    readonly exclude?: ReadonlySet<string>;
    readonly page: number;
    readonly pageSize: number;
  }): Promise<{ items: DirectoryPerson[]; total: number }> {
    const status = input.includeDisabled ? undefined : 'enabled';
    const matched =
      (await this.match(input.search, { status, exclude: input.exclude })) ??
      (await this.people())
        .filter(
          (person) =>
            (!status || !person.disabled) && !input.exclude?.has(person.id),
        )
        .sort(
          (a, b) =>
            collator.compare(a.name, b.name) || a.id.localeCompare(b.id),
        );
    const from = (input.page - 1) * input.pageSize;
    return {
      items: matched.slice(from, from + input.pageSize),
      total: matched.length,
    };
  }
}

export const userDirectoryToken: ServiceToken<UserDirectory> =
  createServiceToken<UserDirectory>('erp2.users.directory');
