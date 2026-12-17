import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  stat,
} from 'node:fs/promises';
import path from 'node:path';

/**
 * Installing the database (about 290 migrations, then the seeds) took 66 s in every test file that boots an
 * application, so a wide run spent over an hour on it. The first application of a run installs as before and its
 * database is kept as a template; the next ones start on a copy and have nothing left to migrate.
 *
 * The template's name is a hash of everything the installed database depends on: the sources of `server/`, `database/`
 * and `packages/`, the lockfile, the plugins' patches and the test's own configuration. Any change makes a new one, so a
 * stale template is never used. SQLite only: a PostgreSQL run installs each time.
 *
 * `ERP_TEST_DB_TEMPLATE=off` installs every time, for a test run that must prove the installation itself.
 */
const ROOT = path.resolve(import.meta.dirname, '../..');
const CACHE = path.join(ROOT, 'node_modules/.cache/erp2-test-database');
const SOURCES = ['server', 'database', 'packages', 'patches'];
const FILES = ['pnpm-lock.yaml', 'package.json'];
const KEPT = 4;

interface ServerOptions {
  readonly configPath?: string;
  readonly env?: Record<string, unknown>;
}
interface Connection {
  readonly dialect?: string;
  readonly filename?: string;
  readonly migrations?: { readonly autoRun?: boolean };
  readonly seeds?: { readonly autoRun?: boolean };
}
interface Config {
  readonly database?: {
    readonly connections?: Readonly<Record<string, Connection>>;
  };
}

let sources: Promise<string> | undefined;

async function hashSources(): Promise<string> {
  const hash = createHash('sha256');
  const names: string[] = [...FILES];
  for (const folder of SOURCES) {
    if (!existsSync(path.join(ROOT, folder))) continue;
    const entries = await readdir(path.join(ROOT, folder), {
      recursive: true,
      withFileTypes: true,
    });
    for (const entry of entries) {
      const file = path.relative(ROOT, path.join(entry.parentPath, entry.name));
      if (entry.isFile() && !/(^|\/)(node_modules|dist)\//u.test(file))
        names.push(file);
    }
  }
  for (const name of names.sort()) {
    hash.update(name);
    hash.update(await readFile(path.join(ROOT, name)));
  }
  return hash.digest('hex');
}

/** Where the template of this start belongs, or nothing when the start must install by itself. */
async function templateOf(
  options: ServerOptions,
): Promise<{ template: string; database: string } | undefined> {
  if (process.env.ERP_TEST_DB_TEMPLATE === 'off' || !options.configPath) return;
  const config = JSON.parse(
    await readFile(options.configPath, 'utf8'),
  ) as Config;
  const connections = Object.entries(config.database?.connections ?? {});
  const [name, main] = connections[0] ?? [];
  if (connections.length !== 1 || name !== 'main' || !main) return;
  if (main.dialect !== 'sqlite' || !main.filename) return;
  if (!main.migrations?.autoRun || !main.seeds?.autoRun) return;
  // A database somebody already filled, such as a second start on the same one, stays as it is.
  if (existsSync(main.filename) && (await stat(main.filename)).size > 0) return;
  sources ??= hashSources();
  const own = JSON.stringify(config)
    .replaceAll(JSON.stringify(main.filename), '""')
    .replaceAll(path.dirname(options.configPath), '');
  const env = JSON.stringify({ ...options.env, APP_STORAGE_DIR: '' });
  const key = createHash('sha256')
    .update(await sources)
    .update(own)
    .update(env)
    .digest('hex')
    .slice(0, 32);
  return {
    template: path.join(CACHE, `${key}.sqlite`),
    database: main.filename,
  };
}

async function keepTemplate(database: string, template: string): Promise<void> {
  await mkdir(CACHE, { recursive: true });
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  const part = `${template}.${process.pid}.part`;
  const source = new DatabaseSync(database);
  try {
    // One consistent file, whatever the application still holds open.
    source.prepare('VACUUM INTO ?').run(part);
  } finally {
    source.close();
  }
  await rename(part, template);
  const files = await Promise.all(
    (await readdir(CACHE))
      .filter((name) => name.endsWith('.sqlite'))
      .map(async (name) => {
        const file = path.join(CACHE, name);
        return { file, at: (await stat(file)).mtimeMs };
      }),
  );
  for (const { file } of files.sort((a, b) => b.at - a.at).slice(KEPT))
    await rm(file, { force: true });
}

/** The same `createServer`, started on a copy of the installed database when there is one. */
export function withDatabaseTemplate<Options extends ServerOptions, Server>(
  createServer: (options: Options) => Promise<Server> | Server,
): (options: Options) => Promise<Server> {
  return async (options) => {
    const found = await templateOf(options);
    if (!found) return createServer(options);
    if (existsSync(found.template)) {
      await copyFile(found.template, found.database);
      return createServer(options);
    }
    const server = await createServer(options);
    await keepTemplate(found.database, found.template);
    return server;
  };
}
