import type { DatabaseExplorerClient } from '@nocobase/app-plugin-database-explorer/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ArrowRight,
  ChevronRight,
  KeyRound,
  Link2,
  ListOrdered,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';
import { Badge } from '#components/ui/badge';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#components/ui/collapsible';
import { Skeleton } from '#components/ui/skeleton';
import {
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';

import { Recovery, StatusLine } from './feedback.js';
import { Name } from './name.js';
import { describeFailure, useMediaQuery, useRead } from './read.js';
import { TYPE_GROUPS, physicalTypeGroup } from './type-groups.js';

// The client entry exports the method but not this response type by name.
type PhysicalCollectionDetail = Awaited<
  ReturnType<DatabaseExplorerClient['physicalCollection']>
>;
type Physical = PhysicalCollectionDetail['schema']['physical'];
type Column = Physical['columns'][number];
type IndexKey = Physical['indexes'][number]['keys'][number];

/** From this width the columns show as a table; below it, as stacked blocks (as the fields do). */
const WIDE_QUERY = '(min-width: 40rem)';

export interface PhysicalPanelProps {
  readonly client: DatabaseExplorerClient;
  readonly connection: string;
  readonly table: string;
}

/**
 * The table as the database stores it (2026-11-22, docs/design: references Supabase, TablePlus, DBConvert, Xata,
 * Quail, a shadcn schema block, ERPNext's DocType fields): columns with the Fields tab's type tiles, the primary key
 * and references marked on the column they belong to, then indexes and constraints as compact lists. Read from
 * `physicalSchema` only when this tab is opened, so browsing fields never pays for it. Read-only, like the whole
 * explorer. What the database could not inspect is listed behind a collapsed note, as the Fields tab does.
 */
export function PhysicalPanel({
  client,
  connection,
  table,
}: PhysicalPanelProps): ReactElement {
  const { t } = useTranslation();
  const wide = useMediaQuery(WIDE_QUERY);
  const read = useRead<PhysicalCollectionDetail>(
    `${connection}\n${table}\nphysical`,
    () => client.physicalCollection(connection, table),
  );

  if (read.status === 'loading') return <PhysicalPlaceholder />;
  if (read.status === 'error') {
    const failure = describeFailure(read.error);
    return (
      <div className='flex flex-col items-center gap-2 pb-4'>
        <StatusLine notice={failure} />
        <Recovery failure={failure} onRetry={read.reload} />
      </div>
    );
  }

  const physical = read.data.schema.physical;
  const notes = [
    ...(Object.entries(physical.inspection.aspects) as [string, string][])
      .filter(([, status]) => status !== 'complete')
      .map(([aspect, status]) =>
        t(`databaseExplorer.physical.aspectStatus.${status}`, {
          aspect: t(`databaseExplorer.physical.aspect.${aspect}`, {
            defaultValue: aspect,
          }),
        }),
      ),
    ...physical.inspection.warnings.map((warning) => warning.message),
  ];
  const columns = [...physical.columns].sort(
    (a, b) => a.ordinalPosition - b.ordinalPosition,
  );
  const primary = new Set(physical.primaryKey?.columns ?? []);
  // A single-column reference is shown on its column; a composite one only under Constraints.
  const references = new Map<string, { table: string; column: string }>();
  for (const key of physical.foreignKeys)
    if (key.columns.length === 1 && key.columns[0])
      references.set(key.columns[0], {
        table: key.referencedCollection.tableName,
        column: key.referencedColumns[0] ?? '',
      });
  const constraintCount =
    physical.uniqueConstraints.length +
    physical.foreignKeys.length +
    physical.checkConstraints.length;

  return (
    <div className='flex flex-col gap-6 py-4'>
      {notes.length ? (
        <Collapsible>
          <CollapsibleTrigger className='mx-4 flex min-h-8 items-center gap-1 rounded-md text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-11 [&[data-panel-open]>svg]:rotate-90'>
            <ChevronRight
              aria-hidden='true'
              className='size-3.5 shrink-0 transition-transform'
            />
            {t('databaseExplorer.warnings', { count: notes.length })}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div
              role='note'
              className='mt-2 border-y bg-muted/30 px-4 py-3 text-xs text-muted-foreground'
            >
              <p className='mb-2'>
                {t('databaseExplorer.physical.incomplete')}
              </p>
              <ul className='list-disc pl-4 wrap-anywhere'>
                {notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            </div>
          </CollapsibleContent>
        </Collapsible>
      ) : null}

      <Section
        id='columns'
        title={t('databaseExplorer.physical.columns')}
        count={columns.length}
      >
        {wide ? (
          // A plain table, as the Fields tab uses, so the headings can stick to the scrolling panel.
          <table className='w-full table-fixed caption-bottom border-t text-sm'>
            <TableHeader className='sticky top-11 z-10 bg-card shadow-[inset_0_-1px_0_var(--border)] lg:top-0'>
              <TableRow className='hover:bg-transparent'>
                <TableHead className='w-[32%] pl-4'>
                  {t('databaseExplorer.physical.col.name')}
                </TableHead>
                <TableHead className='w-[20%]'>
                  {t('databaseExplorer.physical.col.type')}
                </TableHead>
                <TableHead className='w-[14%]'>
                  {t('databaseExplorer.physical.col.nullable')}
                </TableHead>
                <TableHead className='w-[16%]'>
                  {t('databaseExplorer.physical.col.default')}
                </TableHead>
                <TableHead className='pr-4'>
                  {t('databaseExplorer.column.references')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {columns.map((column) => (
                <TableRow key={column.columnName}>
                  <TableCell className='pl-4 align-top whitespace-normal'>
                    <ColumnName
                      column={column}
                      primary={primary.has(column.columnName)}
                    />
                  </TableCell>
                  <TableCell className='align-top whitespace-normal'>
                    <code className='font-mono text-xs wrap-anywhere'>
                      {nativeType(column)}
                    </code>
                  </TableCell>
                  <TableCell className='align-top whitespace-normal'>
                    {t(`databaseExplorer.${column.nullable ? 'yes' : 'no'}`)}
                  </TableCell>
                  <TableCell className='align-top whitespace-normal'>
                    {column.default ? (
                      <code className='font-mono text-xs text-muted-foreground wrap-anywhere'>
                        {column.default.expression}
                      </code>
                    ) : null}
                  </TableCell>
                  <TableCell className='pr-4 align-top whitespace-normal'>
                    <Reference target={references.get(column.columnName)} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </table>
        ) : (
          <ul className='flex flex-col border-y'>
            {columns.map((column) => {
              const reference = references.get(column.columnName);
              return (
                <li
                  key={column.columnName}
                  className='flex flex-col gap-1 border-b px-4 py-2.5 last:border-b-0'
                >
                  <div className='flex items-start justify-between gap-3'>
                    <div className='min-w-0'>
                      <ColumnName
                        column={column}
                        primary={primary.has(column.columnName)}
                      />
                    </div>
                    <code className='max-w-[45%] shrink-0 text-right font-mono text-xs wrap-anywhere'>
                      {nativeType(column)}
                    </code>
                  </div>
                  <div className='flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-muted-foreground'>
                    <span className={cn(!column.nullable && 'text-foreground')}>
                      {t(
                        `databaseExplorer.nullableTag.${column.nullable ? 'yes' : 'no'}`,
                      )}
                    </span>
                    {column.default ? (
                      <span className='font-mono wrap-anywhere'>
                        {`= ${column.default.expression}`}
                      </span>
                    ) : null}
                    {reference ? (
                      <span className='flex min-w-0 items-baseline gap-1'>
                        <ArrowRight
                          aria-hidden='true'
                          className='size-3 shrink-0 self-center'
                        />
                        <span className='sr-only'>
                          {t('databaseExplorer.column.references')}
                        </span>
                        <Reference target={reference} />
                      </span>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Section
        id='primary-key'
        title={t('databaseExplorer.physical.primaryKey')}
      >
        {physical.primaryKey?.columns.length ? (
          <ul className='flex flex-col border-y'>
            <Line
              icon={KeyRound}
              tone='amber'
              name={physical.primaryKey.name}
              body={physical.primaryKey.columns.join(', ')}
            />
          </ul>
        ) : (
          <None />
        )}
      </Section>

      <Section
        id='indexes'
        title={t('databaseExplorer.physical.indexes')}
        count={physical.indexes.length}
      >
        {physical.indexes.length ? (
          <ul className='flex flex-col border-y'>
            {physical.indexes.map((index) => (
              <Line
                key={index.name}
                icon={ListOrdered}
                tone={index.unique ? 'violet' : 'slate'}
                name={index.name}
                body={`${index.keys.map(indexKey).join(', ')}${
                  index.includeColumns?.length
                    ? ` + ${index.includeColumns.join(', ')}`
                    : ''
                }`}
                tags={[
                  index.unique ? t('databaseExplorer.physical.unique') : '',
                  index.partial ? t('databaseExplorer.physical.partial') : '',
                  index.method ?? '',
                ]}
                note={index.predicate}
              />
            ))}
          </ul>
        ) : (
          <None />
        )}
      </Section>

      <Section
        id='constraints'
        title={t('databaseExplorer.physical.constraints')}
        count={constraintCount}
      >
        {constraintCount ? (
          <ul className='flex flex-col border-y'>
            {physical.uniqueConstraints.map((constraint, position) => (
              <Line
                key={`unique-${constraint.name ?? position}`}
                icon={ShieldCheck}
                tone='violet'
                name={constraint.name}
                body={constraint.columns.join(', ')}
                tags={[t('databaseExplorer.physical.unique')]}
              />
            ))}
            {physical.foreignKeys.map((key, position) => (
              <Line
                key={`fk-${key.name ?? position}`}
                icon={Link2}
                tone='magenta'
                name={key.name}
                body={`${key.columns.join(', ')} → ${key.referencedCollection.tableName}(${key.referencedColumns.join(', ')})`}
                tags={[t('databaseExplorer.physical.foreignKey')]}
                note={[
                  key.onDelete
                    ? t('databaseExplorer.physical.onDelete', {
                        action: key.onDelete,
                      })
                    : '',
                  key.onUpdate
                    ? t('databaseExplorer.physical.onUpdate', {
                        action: key.onUpdate,
                      })
                    : '',
                ]
                  .filter(Boolean)
                  .join('; ')}
              />
            ))}
            {physical.checkConstraints.map((check, position) => (
              <Line
                key={`check-${check.name ?? position}`}
                icon={ShieldCheck}
                tone='teal'
                name={check.name}
                body={check.expression}
                tags={[t('databaseExplorer.physical.check')]}
              />
            ))}
          </ul>
        ) : (
          <None />
        )}
      </Section>

      {physical.viewDefinition ? (
        <Section
          id='view-definition'
          title={t('databaseExplorer.physical.viewDefinition')}
        >
          <pre className='mx-4 overflow-x-auto rounded-lg border bg-muted/40 p-3 font-mono text-xs whitespace-pre-wrap'>
            {physical.viewDefinition}
          </pre>
        </Section>
      ) : null}
    </div>
  );
}

function nativeType(column: Column): string {
  return column.nativeTypeSchema
    ? `${column.nativeTypeSchema}.${column.nativeType}`
    : column.nativeType;
}

function indexKey(key: IndexKey): string {
  const base = key.columnName ?? `(${key.expression})`;
  return key.order === 'desc' ? `${base} desc` : base;
}

/** The column's name set as the Fields tab sets a field's: type tile, medium-weight name, its key and value marks. */
function ColumnName({
  column,
  primary,
}: {
  readonly column: Column;
  readonly primary: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const group = TYPE_GROUPS[physicalTypeGroup(column.dataType)];
  return (
    <div className='flex min-w-0 items-start gap-2'>
      <IconTile icon={group.icon} tone={group.tone} size={24} />
      <div className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1'>
        <span className='min-w-0 font-medium wrap-break-word'>
          <Name value={column.columnName} />
        </span>
        {primary ? (
          <Badge variant='secondary' data-size='sm'>
            <KeyRound aria-hidden='true' />
            {t('databaseExplorer.primaryKey')}
          </Badge>
        ) : null}
        {column.autoIncrement ? (
          <Badge variant='secondary' data-size='sm'>
            {t('databaseExplorer.physical.autoIncrement')}
          </Badge>
        ) : null}
        {column.generated ? (
          <Badge variant='secondary' data-size='sm'>
            {t('databaseExplorer.physical.generated')}
          </Badge>
        ) : null}
      </div>
    </div>
  );
}

/** A referenced table and column, set as the Fields tab sets a field's reference. */
function Reference({
  target,
}: {
  readonly target: { table: string; column: string } | undefined;
}): ReactElement {
  const { t } = useTranslation();
  if (!target)
    return (
      <span className='text-muted-foreground'>
        <span aria-hidden='true'>—</span>
        <span className='sr-only'>{t('databaseExplorer.none')}</span>
      </span>
    );
  return (
    <span className='wrap-break-word'>
      <span className='font-medium text-foreground'>
        <Name value={target.table} />
      </span>
      <span className='text-muted-foreground'>.{target.column}</span>
    </span>
  );
}

function Section({
  id,
  title,
  count,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly count?: number;
  readonly children: ReactNode;
}): ReactElement {
  const headingId = `database-explorer-physical-${id}`;
  return (
    <section aria-labelledby={headingId} className='flex flex-col gap-2'>
      <h3
        id={headingId}
        className='flex items-center gap-2 px-4 font-heading text-sm font-semibold'
      >
        {title}
        {count !== undefined ? (
          <span className='text-xs font-normal text-muted-foreground tabular-nums'>
            {count}
          </span>
        ) : null}
      </h3>
      {children}
    </section>
  );
}

/** One key, index or constraint: tile, medium-weight name and tags, then its columns or expression in mono. */
function Line({
  icon,
  tone,
  name,
  body,
  tags = [],
  note,
}: {
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly name?: string;
  readonly body: string;
  readonly tags?: readonly string[];
  readonly note?: string;
}): ReactElement {
  return (
    <li className='flex items-start gap-2 border-b px-4 py-2.5 text-sm last:border-b-0'>
      <IconTile icon={icon} tone={tone} size={24} />
      <div className='flex min-w-0 flex-1 flex-col gap-1'>
        {name || tags.some(Boolean) ? (
          <div className='flex flex-wrap items-center gap-x-2 gap-y-1'>
            {name ? (
              <span className='min-w-0 font-medium wrap-break-word'>
                <Name value={name} />
              </span>
            ) : null}
            {tags.filter(Boolean).map((tag) => (
              <Badge key={tag} variant='secondary' data-size='sm'>
                {tag}
              </Badge>
            ))}
          </div>
        ) : null}
        <code className='font-mono text-xs wrap-anywhere'>{body}</code>
        {note ? (
          <span className='font-mono text-xs text-muted-foreground wrap-anywhere'>
            {note}
          </span>
        ) : null}
      </div>
    </li>
  );
}

function None(): ReactElement {
  const { t } = useTranslation();
  return (
    <p className='px-4 text-sm text-muted-foreground'>
      {t('databaseExplorer.none')}
    </p>
  );
}

function PhysicalPlaceholder(): ReactElement {
  const { t } = useTranslation();
  return (
    <div
      role='status'
      aria-label={t('databaseExplorer.loading')}
      className='flex flex-col gap-3 p-4'
    >
      {[0, 1, 2, 3].map((key) => (
        <Skeleton key={key} className='h-9 w-full' />
      ))}
    </div>
  );
}
