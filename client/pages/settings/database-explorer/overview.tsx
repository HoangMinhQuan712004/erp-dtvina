import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef } from '@tanstack/react-table';
import {
  DatabaseBackupIcon,
  DatabaseIcon,
  PlugIcon,
  SearchIcon,
  Table2Icon,
} from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';
import { Link, useNavigate } from 'react-router';

import { CellStack, DataTable } from '#components/data-table';
import { IconTile } from '#components/icon-tile';
import { Loading } from '#components/loading';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#components/ui/input-group';
import { useListData } from '#hooks/use-list-data';
import {
  SYSTEM_STATUS_PATH,
  type SystemStatus,
} from '#hooks/use-system-status';

import { agoText, bytesText } from '../technical/format.js';
import { StatusLine } from '../technical/status-line.js';
import { Tile } from '../technical/tile.js';
import type { TableListing } from './model.js';

const FIGURES_PATH = '/technicalFigures/database';

/** What `GET /api/technicalFigures/database` answers (see the route for what each number is and is not). */
interface DatabaseFigures {
  readonly dialect: string;
  readonly version: string | null;
  readonly sizeBytes: number | null;
  readonly tableCount: number;
  readonly bigTables: number | null;
  readonly connections: {
    readonly used: number;
    readonly max: number;
    readonly peakToday: number | null;
  } | null;
  readonly growth: { readonly bytes: number; readonly days: number } | null;
  readonly tables: readonly {
    readonly name: string;
    readonly rows: number | null;
    readonly bytes: number | null;
  }[];
}

const DIALECT_NAMES: Readonly<Record<string, string>> = {
  postgres: 'PostgreSQL',
  sqlite: 'SQLite',
  mysql: 'MySQL',
  mariadb: 'MariaDB',
  mssql: 'SQL Server',
  oracle: 'Oracle',
};

/** A connection holding more than this share of what the server allows is worth a look (the same line as the status page). */
const CONNECTIONS_WARN = 0.8;

interface Row {
  readonly name: string;
  /** The collection the physical table belongs to, when the explorer lists one; the row opens its fields. */
  readonly collection: string | undefined;
  readonly title: string;
  readonly rows: number | null;
  readonly bytes: number | null;
}

/**
 * The first view of System settings → Cơ sở dữ liệu (vong-3/tinh-trang-ai v3): one line saying the database is up, four
 * figures, and the biggest tables. Only sizes and counts come from the server (`/api/technicalFigures/database`); no
 * row of any table is read here. A table that matches a collection opens its fields in the explorer below; searching
 * tables or fields goes straight to the explorer with the search filled in.
 */
export function DatabaseOverview({
  tables,
  tableLink,
  onSearch,
  browseLink,
}: {
  /** Every collection of the connection, to give a physical table its title and a link. */
  readonly tables: TableListing | undefined;
  readonly tableLink: (collection: string) => string;
  readonly onSearch: (query: string) => void;
  /** The explorer with every table listed, for a person who is not looking for one in particular. */
  readonly browseLink: string;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const figures = useListData<{ data: DatabaseFigures }>(FIGURES_PATH, {
    keepPreviousData: true,
  });
  // The status page's own measurement of backups; a viewer who may not read it just sees no backup tile.
  const status = useListData<{ data: SystemStatus }>(SYSTEM_STATUS_PATH, {
    keepPreviousData: true,
  });
  const data = figures.data?.data;

  const rows = useMemo<Row[]>(() => {
    const byTable = new Map(
      (tables?.items ?? []).map((item) => [item.tableName, item]),
    );
    return (data?.tables ?? []).map((table) => {
      const item = byTable.get(table.name);
      return {
        name: table.name,
        collection: item?.name,
        // The same name the explorer opens with (its list and its heading): the collection's title or name, never the
        // physical name as the main name for a table whose collection name differs (loi-dot-1, item 6).
        title: item?.title ?? item?.name ?? table.name,
        rows: table.rows,
        bytes: table.bytes,
      };
    });
  }, [data, tables]);

  const columns: ColumnDef<Row>[] = [
    {
      id: 'table',
      header: t('technical.database.colTable'),
      accessorFn: (row) => row.title,
      cell: ({ row }) => (
        <span className='flex min-w-0 items-center gap-3'>
          <IconTile icon={Table2Icon} tone='slate' size={24} />
          <CellStack
            wrap
            primary={row.original.title}
            secondary={
              row.original.title !== row.original.name ? (
                <span className='font-mono'>{row.original.name}</span>
              ) : undefined
            }
          />
        </span>
      ),
    },
    {
      id: 'rows',
      header: t('technical.database.colRows'),
      accessorFn: (row) => row.rows ?? -1,
      meta: { align: 'end' },
      cell: ({ row }) =>
        row.original.rows === null
          ? '—'
          : row.original.rows.toLocaleString(i18n.language),
    },
    {
      id: 'bytes',
      header: t('technical.database.colSize'),
      accessorFn: (row) => row.bytes ?? -1,
      meta: { align: 'end' },
      cell: ({ row }) =>
        row.original.bytes === null
          ? '—'
          : bytesText(row.original.bytes, i18n.language),
    },
  ];

  if (!data) return figures.error ? <></> : <Loading />;

  const dialect = DIALECT_NAMES[data.dialect] ?? data.dialect;
  const crowded =
    data.connections !== null &&
    data.connections.used / data.connections.max > CONNECTIONS_WARN;
  const backup = status.data?.data.checks.find((c) => c.key === 'backup');
  const backupAt =
    typeof backup?.params?.at === 'string' ? backup.params.at : undefined;
  const growthDays = data.growth
    ? Math.max(1, Math.round(data.growth.days))
    : 0;

  return (
    <div className='flex flex-col gap-4'>
      <StatusLine
        level={crowded ? 'warn' : 'ok'}
        actions={
          <form
            className='w-full sm:w-72'
            onSubmit={(event) => {
              event.preventDefault();
              if (query.trim()) onSearch(query.trim());
            }}
          >
            <InputGroup>
              <InputGroupAddon>
                <SearchIcon aria-hidden />
              </InputGroupAddon>
              <InputGroupInput
                type='search'
                aria-label={t('technical.database.search')}
                placeholder={t('technical.database.search')}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </InputGroup>
          </form>
        }
      >
        <span className='flex flex-wrap items-baseline gap-x-3'>
          {t(
            crowded
              ? 'technical.database.verdict.crowded'
              : 'technical.database.verdict.ok',
          )}
          <span className='font-normal text-muted-foreground'>
            {[dialect, data.version].filter(Boolean).join(' ')}
          </span>
        </span>
      </StatusLine>

      <div className='grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4'>
        {data.sizeBytes !== null ? (
          <Tile
            icon={DatabaseIcon}
            tone='green'
            label={t('technical.database.tiles.size')}
            value={bytesText(data.sizeBytes, i18n.language)}
            hint={
              data.growth
                ? t(
                    data.growth.bytes < 0
                      ? 'technical.database.tiles.sizeDown'
                      : 'technical.database.tiles.sizeUp',
                    {
                      size: bytesText(
                        Math.abs(data.growth.bytes),
                        i18n.language,
                      ),
                      days: growthDays,
                    },
                  )
                : undefined
            }
          />
        ) : null}
        <Tile
          icon={Table2Icon}
          tone='blue'
          label={t('technical.database.tiles.tables')}
          value={data.tableCount.toLocaleString(i18n.language)}
          hint={
            data.bigTables !== null
              ? t('technical.database.tiles.bigTables', {
                  count: data.bigTables,
                })
              : undefined
          }
        />
        {data.connections ? (
          <Tile
            icon={PlugIcon}
            tone='violet'
            label={t('technical.database.tiles.connections')}
            value={`${data.connections.used} / ${data.connections.max}`}
            hint={
              data.connections.peakToday !== null
                ? t('technical.database.tiles.peak', {
                    count: data.connections.peakToday,
                  })
                : undefined
            }
          />
        ) : null}
        {backup ? (
          <Tile
            icon={DatabaseBackupIcon}
            tone='amber'
            label={t('technical.database.tiles.backup')}
            value={
              backupAt
                ? agoText(backupAt, i18n.language)
                : t('technical.database.tiles.backupNone')
            }
            hint={t('technical.database.tiles.backupHint')}
            onClick={() => void navigate('/settings/system-status')}
          />
        ) : null}
      </div>

      <section className='flex flex-col gap-2'>
        <div className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1'>
          <h2 className='text-sm font-semibold'>
            {t('technical.database.biggest')}
          </h2>
          <p className='text-xs text-muted-foreground'>
            {t('technical.database.readOnly')}{' '}
            <Link
              to={browseLink}
              className='font-medium text-primary underline-offset-4 hover:underline'
            >
              {t('technical.database.browse')}
            </Link>
          </p>
        </div>
        <DataTable<Row>
          tableId='settings.database.biggest'
          columns={columns}
          data={rows}
          getRowId={(row) => row.name}
          pagination={false}
          onRowClick={(row) => {
            if (row.original.collection)
              void navigate(tableLink(row.original.collection));
          }}
          renderCard={(row) => (
            <button
              type='button'
              disabled={!row.original.collection}
              onClick={() =>
                row.original.collection &&
                void navigate(tableLink(row.original.collection))
              }
              className='flex w-full items-center justify-between gap-3 rounded-lg border bg-card p-3 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
            >
              <CellStack
                wrap
                primary={row.original.title}
                secondary={
                  row.original.rows === null
                    ? undefined
                    : t('technical.database.rowsShort', {
                        count: row.original.rows,
                      })
                }
              />
              <span className='shrink-0 tabular-nums'>
                {row.original.bytes === null
                  ? '—'
                  : bytesText(row.original.bytes, i18n.language)}
              </span>
            </button>
          )}
        />
      </section>
    </div>
  );
}
