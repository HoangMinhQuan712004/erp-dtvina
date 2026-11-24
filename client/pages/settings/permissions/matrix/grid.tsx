import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { ChevronDown, ChevronRight, Pencil, TriangleAlert } from 'lucide-react';
import {
  memo,
  useCallback,
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from 'react';

import { Button } from '#components/ui/button';
import {
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
} from '#components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import {
  EMPTY_ACCESS,
  type DataScope,
  type GroupLevel,
  type TypeAccess,
} from '../model.js';
import {
  columnState,
  levelOf,
  lockOf,
  scopeState,
  type ColumnGroup,
  type ColumnKey,
  type Draft,
  type MatrixModule,
  type Preset,
  type VisibleSection,
} from './modules.js';
import { SectionMenu } from './overview.js';
import {
  ActionToggle,
  CheckMark,
  LazyMenu,
  LevelSwatch,
  ScopeMeter,
} from './parts.js';

type Column = { readonly key: ColumnKey; readonly group: ColumnGroup };

export interface GridHandlers {
  readonly onOpen: (key: string) => void;
  readonly onToggle: (key: string, action: string) => void;
  readonly onScope: (key: string, scope: DataScope) => void;
  readonly onCycleGroup: (key: string, group: string) => void;
  /** A column, a section row or a "Mọi chứng từ" row: on for every module listed, or off when all hold it. */
  readonly onColumn: (
    modules: readonly MatrixModule[],
    column: ColumnKey,
    on: boolean,
  ) => void;
  readonly onScopes: (
    modules: readonly MatrixModule[],
    scope: DataScope,
  ) => void;
  /** Sets a level on `modules`, the rows of the section on screen. */
  readonly onSectionPreset: (
    section: string,
    preset: Preset,
    modules: readonly MatrixModule[],
  ) => void;
  readonly onSectionDialog: (section: string) => void;
  readonly onCollapse: (section: string) => void;
  readonly onCollapseAll: () => void;
}

export interface GridProps {
  readonly columns: readonly Column[];
  readonly sections: readonly VisibleSection[];
  readonly draft: Draft;
  readonly changed: ReadonlySet<string>;
  readonly editing: boolean;
  readonly collapsed: ReadonlySet<string>;
  readonly selected: string | undefined;
  readonly total: number;
  readonly handlers: GridHandlers;
  readonly empty?: ReactNode;
}

const GROUP_ORDER: readonly ColumnGroup[] = ['read', 'entry', 'risk'];
/**
 * A name in the sticky column: one line with an ellipsis under a mouse (the title shows the rest); on touch, where
 * there is no hover and the column is narrower, up to two lines so a long Vietnamese name reads in full.
 */
const NAME_TEXT =
  'min-w-0 truncate pointer-coarse:line-clamp-2 pointer-coarse:leading-snug pointer-coarse:break-words pointer-coarse:whitespace-normal';
const STICKY_NAME =
  'sticky left-0 z-10 w-56 min-w-56 max-w-56 border-r bg-card pointer-coarse:w-52 pointer-coarse:min-w-52 pointer-coarse:max-w-52';

/**
 * Lưới (mục 6): rows are modules grouped by subsystem with a row per subsystem and, when it has both, one for every
 * document and one for every catalog; columns are the shared actions, then own actions, scope and information groups.
 * The module column sticks left and the two header rows stick on top; the grid scrolls on its own.
 */
export const Grid = memo(function Grid({
  columns,
  sections,
  draft,
  changed,
  editing,
  collapsed,
  selected,
  total,
  handlers,
  empty,
}: GridProps): ReactElement {
  const { t } = useTranslation();
  const allVisible = sections.flatMap((section) => section.visible);
  // Kept between renders: the memoized rows take it, and a new set each time would re-render every row on a tick.
  const groups = useMemo(
    () =>
      GROUP_ORDER.map((group) => ({
        group,
        count: columns.filter((column) => column.group === group).length,
      })).filter((item) => item.count),
    [columns],
  );
  const firstOfGroup = useMemo(
    () =>
      new Set(
        groups.map(
          (item) => columns.find((column) => column.group === item.group)!.key,
        ),
      ),
    [groups, columns],
  );
  const anyCollapsed = sections.some((section) => collapsed.has(section.key));

  const onKeyDown = useCallback((event: KeyboardEvent<HTMLTableElement>) => {
    const cell = (event.target as HTMLElement).closest<HTMLElement>(
      '[data-cell]',
    );
    if (!cell) return;
    const [row, col] = cell.dataset.cell!.split(':').map(Number) as [
      number,
      number,
    ];
    const step: Record<string, [number, number]> = {
      ArrowRight: [0, 1],
      ArrowLeft: [0, -1],
      ArrowDown: [1, 0],
      ArrowUp: [-1, 0],
    };
    const move = step[event.key];
    if (!move) return;
    event.preventDefault();
    const table = event.currentTarget;
    let [r, c] = [row + move[0], col + move[1]];
    for (let tries = 0; tries < 400 && r >= 0 && c >= 0; tries++) {
      const next = table.querySelector<HTMLElement>(
        `[data-cell="${r}:${c}"]:not([disabled])`,
      );
      if (next && !next.closest('tr[hidden]')) {
        next.focus();
        return;
      }
      r += move[0];
      c += move[1];
      if (c > 40) return;
      if (r > 400) return;
    }
  }, []);

  // Every module of the catalog keeps its row; the filter, the search and a collapsed subsystem only hide rows
  // (`hidden`), so a search or a filter shows and hides memoized rows instead of mounting them again. Row numbers
  // (the cells' `data-cell`) follow the full list and stay put; the arrow keys skip hidden rows.
  let row = 0;
  let shownRows = 0;
  const body: ReactElement[] = [];
  for (const section of sections) {
    const isCollapsed = collapsed.has(section.key);
    const sectionShown = section.visible.length > 0;
    body.push(
      <GroupRow
        key={`s:${section.key}`}
        kind='section'
        label={section.title}
        sectionKey={section.key}
        modules={section.visible}
        allModules={section.modules}
        draft={draft}
        signature={groupSignature(
          draft,
          section.visible,
          section.modules,
          columns,
        )}
        columns={columns}
        firstOfGroup={firstOfGroup}
        editing={editing}
        row={row++}
        collapsed={isCollapsed}
        hidden={!sectionShown}
        handlers={handlers}
      />,
    );
    if (sectionShown) shownRows += 1;
    const visible = new Set(section.visible);
    const byKind = (kind: MatrixModule['kind']) => ({
      all: section.modules.filter((module) => module.kind === kind),
      shown: section.visible.filter((module) => module.kind === kind),
    });
    const documents = byKind('document');
    const catalogs = byKind('catalog');
    const admin = byKind('admin');
    const both = documents.shown.length > 0 && catalogs.shown.length > 0;
    const hasBoth = documents.all.length > 0 && catalogs.all.length > 0;
    for (const [kind, list] of [
      ['documents', documents],
      ['catalogs', catalogs],
      ['admin', admin],
    ] as const) {
      if (!list.all.length) continue;
      if (hasBoth && kind !== 'admin') {
        const subShown = both && !isCollapsed;
        body.push(
          <GroupRow
            key={`${kind}:${section.key}`}
            kind='sub'
            label={t(
              kind === 'documents'
                ? 'permissionMatrix.grid.allDocuments'
                : 'permissionMatrix.grid.allCatalogs',
            )}
            sectionKey={section.key}
            modules={list.shown}
            allModules={list.shown}
            draft={draft}
            signature={groupSignature(draft, list.shown, list.shown, columns)}
            columns={columns}
            firstOfGroup={firstOfGroup}
            editing={editing}
            row={row++}
            collapsed={false}
            hidden={!subShown}
            handlers={handlers}
          />,
        );
        if (subShown) shownRows += 1;
      }
      for (const module of list.all) {
        const moduleShown = !isCollapsed && visible.has(module);
        body.push(
          <ModuleRow
            key={module.key}
            module={module}
            access={draft[module.key] ?? EMPTY_ACCESS}
            changed={changed.has(module.key)}
            selected={selected === module.key}
            editing={editing}
            columns={columns}
            firstOfGroup={firstOfGroup}
            row={row++}
            hidden={!moduleShown}
            handlers={handlers}
          />,
        );
        if (moduleShown) shownRows += 1;
      }
    }
  }

  const headerCell =
    'sticky z-20 border-b bg-muted px-1 text-xs font-medium text-muted-foreground';
  return (
    <table
      className='w-max min-w-full border-separate border-spacing-0 text-sm'
      aria-readonly={!editing || undefined}
      onKeyDown={editing ? onKeyDown : undefined}
    >
      <thead>
        <tr className='h-7'>
          <th className={cn(headerCell, STICKY_NAME, 'top-0 z-30')} />
          {groups.map((item) => (
            <th
              key={item.group}
              colSpan={item.count}
              scope='colgroup'
              className={cn(
                headerCell,
                'top-0 border-l text-center text-[11px] tracking-wide uppercase',
              )}
            >
              <span className='inline-flex items-center gap-1'>
                {t(`permissionMatrix.columns.groupTitles.${item.group}`)}
                {/* The risk mark goes once on the group, not on every column (owner's review rule 6). */}
                {item.group === 'risk' ? (
                  <TriangleAlert
                    aria-hidden
                    className='size-3 shrink-0 text-(--status-warning)'
                  />
                ) : null}
              </span>
            </th>
          ))}
          <th className={cn(headerCell, 'top-0 border-l')} colSpan={3} />
        </tr>
        <tr className='h-9'>
          <th
            scope='col'
            className={cn(headerCell, STICKY_NAME, 'top-7 z-30 text-left')}
          >
            <span className='flex items-center gap-1 pl-2'>
              <span className='truncate'>
                {t('permissionMatrix.columns.module', { count: total })}
              </span>
              <Button
                variant='ghost'
                size='xs'
                className='ml-auto font-normal pointer-coarse:h-8'
                onClick={handlers.onCollapseAll}
              >
                {t(
                  anyCollapsed
                    ? 'permissionMatrix.grid.expandAll'
                    : 'permissionMatrix.grid.collapseAll',
                )}
              </Button>
            </span>
          </th>
          {columns.map((column) => (
            <th
              key={column.key}
              scope='col'
              className={cn(
                headerCell,
                'top-7 min-w-10 px-1.5 text-center whitespace-nowrap pointer-coarse:min-w-11',
                firstOfGroup.has(column.key) && 'border-l',
              )}
            >
              <ColumnHeader
                column={column}
                editing={editing}
                modules={allVisible}
                onColumn={handlers.onColumn}
              />
            </th>
          ))}
          <th
            scope='col'
            className={cn(headerCell, 'top-7 min-w-44 border-l text-left')}
          >
            <span className='pl-2'>{t('permissionMatrix.columns.own')}</span>
          </th>
          <th
            scope='col'
            className={cn(headerCell, 'top-7 min-w-36 text-left')}
          >
            <span className='pl-2'>{t('permissionMatrix.columns.scope')}</span>
          </th>
          <th
            scope='col'
            className={cn(headerCell, 'top-7 min-w-52 text-left')}
          >
            <span className='pl-2'>{t('permissionMatrix.columns.groups')}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {body}
        {shownRows ? null : (
          <tr>
            <td
              colSpan={columns.length + 4}
              className='sticky left-0 h-14 px-3 text-muted-foreground'
            >
              {empty}
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
});

const ColumnHeader = memo(
  ColumnHeaderView,
  (prev, next) =>
    prev.column === next.column &&
    prev.editing === next.editing &&
    prev.onColumn === next.onColumn &&
    sameList(prev.modules, next.modules),
);

function ColumnHeaderView({
  column,
  editing,
  modules,
  onColumn,
}: {
  readonly column: Column;
  readonly editing: boolean;
  readonly modules: readonly MatrixModule[];
  readonly onColumn: GridHandlers['onColumn'];
}): ReactElement {
  const { t } = useTranslation();
  const full = t(`permissionMatrix.columns.full.${column.key}`);
  // Never truncated: the column is as wide as its label (owner's review rule 6).
  const content = t(`permissionMatrix.columns.short.${column.key}`);
  if (!editing)
    return (
      <span title={full} className='inline-flex items-center justify-center'>
        {content}
        <span className='sr-only'>{full}</span>
      </span>
    );
  return (
    <LazyMenu
      trigger={(props) => (
        <button
          {...props}
          type='button'
          title={t('permissionMatrix.grid.columnMenu', { action: full })}
          aria-label={t('permissionMatrix.grid.columnMenu', { action: full })}
          className='inline-flex h-7 items-center justify-center rounded-md px-1 outline-none hover:bg-(--hover) hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-10'
        >
          {content}
        </button>
      )}
    >
      <DropdownMenuContent className='w-56'>
        <DropdownMenuGroup>
          <DropdownMenuLabel>
            {t('permissionMatrix.grid.columnMenu', { action: full })}
          </DropdownMenuLabel>
          <DropdownMenuItem onClick={() => onColumn(modules, column.key, true)}>
            {t('permissionMatrix.grid.columnOn')}
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() => onColumn(modules, column.key, false)}
          >
            {t('permissionMatrix.grid.columnOff')}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </LazyMenu>
  );
}

const cellBase = 'border-b px-0 text-center align-middle';

/** Same modules in the same order: the visible lists are rebuilt on each tick, their contents rarely change. */
const sameList = <T,>(a: readonly T[], b: readonly T[]) =>
  a === b ||
  (a.length === b.length && a.every((item, index) => item === b[index]));

/**
 * What a group row shows that depends on the draft: its tri-state cells, scope, counts. The row re-renders when this
 * changes, not on every tick of a module elsewhere (each holds a Select, the costliest part of a row).
 */
function groupSignature(
  draft: Draft,
  modules: readonly MatrixModule[],
  allModules: readonly MatrixModule[],
  columns: readonly Column[],
): string {
  const states = columns.map(
    (column) => columnState(draft, modules, column.key) ?? '',
  );
  const granted = allModules.filter(
    (module) => (draft[module.key] ?? EMPTY_ACCESS).actions.length,
  ).length;
  let ownHeld = 0;
  for (const module of modules) {
    const access = draft[module.key] ?? EMPTY_ACCESS;
    for (const action of module.actions)
      if (!action.column && access.actions.includes(action.name)) ownHeld += 1;
  }
  const scope = scopeState(
    draft,
    modules.filter((module) => module.scopes.length),
  );
  return `${states.join(',')}|${granted}|${ownHeld}|${scope ?? ''}`;
}

type GroupRowProps = Parameters<typeof GroupRowView>[0] & {
  readonly signature: string;
};

const GroupRow = memo(
  function GroupRow({ signature: _signature, ...props }: GroupRowProps) {
    return <GroupRowView {...props} />;
  },
  // `draft` is left out on purpose: `signature` holds all the row takes from it.
  (prev, next) =>
    prev.signature === next.signature &&
    prev.kind === next.kind &&
    prev.label === next.label &&
    prev.sectionKey === next.sectionKey &&
    sameList(prev.modules, next.modules) &&
    sameList(prev.allModules, next.allModules) &&
    prev.columns === next.columns &&
    prev.firstOfGroup === next.firstOfGroup &&
    prev.editing === next.editing &&
    prev.row === next.row &&
    prev.collapsed === next.collapsed &&
    prev.hidden === next.hidden &&
    prev.handlers === next.handlers,
);

function GroupRowView({
  kind,
  label,
  sectionKey,
  modules,
  allModules,
  draft,
  columns,
  firstOfGroup,
  editing,
  row,
  collapsed,
  hidden,
  handlers,
}: {
  readonly kind: 'section' | 'sub';
  readonly label: string;
  readonly sectionKey: string;
  readonly modules: readonly MatrixModule[];
  readonly allModules: readonly MatrixModule[];
  readonly draft: Draft;
  readonly columns: readonly Column[];
  readonly firstOfGroup: ReadonlySet<ColumnKey>;
  readonly editing: boolean;
  readonly row: number;
  readonly collapsed: boolean;
  readonly hidden: boolean;
  readonly handlers: GridHandlers;
}): ReactElement {
  const { t } = useTranslation();
  const section = kind === 'section';
  const granted = allModules.filter(
    (module) => (draft[module.key] ?? EMPTY_ACCESS).actions.length,
  ).length;
  let own = 0;
  let ownHeld = 0;
  for (const module of modules) {
    const access = draft[module.key] ?? EMPTY_ACCESS;
    for (const action of module.actions)
      if (!action.column) {
        own += 1;
        if (access.actions.includes(action.name)) ownHeld += 1;
      }
  }
  const scoped = modules.filter((module) => module.scopes.length);
  const scope = scopeState(draft, scoped);
  const bg = section ? 'bg-muted/60' : 'bg-card';
  return (
    <tr hidden={hidden} className={cn('h-10 pointer-coarse:h-11', bg)}>
      <th
        scope='row'
        className={cn(
          STICKY_NAME,
          bg,
          'border-b text-left',
          section ? 'font-semibold' : 'font-normal text-muted-foreground',
        )}
      >
        <span
          className={cn('flex items-center gap-1', section ? 'pl-1' : 'pl-7')}
        >
          {section ? (
            <Button
              variant='ghost'
              size='icon-xs'
              className='pointer-coarse:size-9'
              aria-expanded={!collapsed}
              aria-label={t(
                collapsed
                  ? 'permissionMatrix.grid.expand'
                  : 'permissionMatrix.grid.collapse',
                { section: label },
              )}
              onClick={() => handlers.onCollapse(sectionKey)}
            >
              {collapsed ? <ChevronRight /> : <ChevronDown />}
            </Button>
          ) : null}
          <span className={cn('flex-1', NAME_TEXT)}>{label}</span>
          {section ? (
            <span
              className='px-1 text-xs font-normal text-muted-foreground tabular-nums'
              title={t('permissionMatrix.overview.sectionCount', {
                granted,
                total: allModules.length,
              })}
            >
              {granted}/{allModules.length}
            </span>
          ) : null}
          {section && editing ? (
            <SectionMenu
              section={{ key: sectionKey, title: label }}
              onPreset={(key, preset) =>
                handlers.onSectionPreset(key, preset, modules)
              }
              onDialog={handlers.onSectionDialog}
            />
          ) : null}
        </span>
      </th>
      {columns.map((column, index) => {
        const state = columnState(draft, modules, column.key);
        const border = firstOfGroup.has(column.key) && 'border-l';
        if (!state)
          return (
            <td key={column.key} className={cn(cellBase, border)}>
              <span className='text-muted-foreground/50' aria-hidden>
                –
              </span>
            </td>
          );
        const full = t(`permissionMatrix.columns.full.${column.key}`);
        const name = t('permissionMatrix.grid.groupCell', {
          action: full,
          target: label,
        });
        return (
          <td key={column.key} className={cn(cellBase, border)}>
            {editing ? (
              <button
                type='button'
                role='checkbox'
                aria-checked={
                  state === 'all' ? true : state === 'some' ? 'mixed' : false
                }
                aria-label={name}
                title={name}
                data-cell={`${row}:${index}`}
                onClick={() =>
                  handlers.onColumn(modules, column.key, state !== 'all')
                }
                className='inline-flex size-10 items-center justify-center rounded-md outline-none hover:bg-(--hover) focus-visible:ring-3 focus-visible:ring-ring/50'
              >
                <CheckMark
                  state={state}
                  risk={column.group === 'risk'}
                  readOnly={false}
                />
              </button>
            ) : (
              <span
                role='img'
                aria-label={`${name}: ${t(`permissionMatrix.grid.state.${state}`)}`}
                className='inline-flex size-10 items-center justify-center'
              >
                <CheckMark
                  state={state}
                  risk={column.group === 'risk'}
                  readOnly
                />
              </span>
            )}
          </td>
        );
      })}
      <td className={cn(cellBase, 'border-l px-2 text-left')}>
        {own ? (
          <span className='text-xs text-muted-foreground tabular-nums'>
            {ownHeld}/{own}
          </span>
        ) : null}
      </td>
      <td className={cn(cellBase, 'px-2 text-left')}>
        {!scoped.length ? null : editing ? (
          <ScopeSelect
            label={t('permissionMatrix.grid.setScopeFor', { target: label })}
            value={scope === 'mixed' ? undefined : scope}
            placeholder={
              scope === 'mixed'
                ? t('permissionMatrix.grid.mixed')
                : t('permissionMatrix.grid.setScope')
            }
            options={['erp.all', 'erp.unit', 'erp.personal']}
            onChange={(next) => handlers.onScopes(modules, next)}
          />
        ) : scope ? (
          <span className='text-xs text-muted-foreground'>
            {scope === 'mixed'
              ? t('permissionMatrix.grid.mixed')
              : t(`docs.scopes.${scope.slice(4)}`)}
          </span>
        ) : null}
      </td>
      <td className={cellBase} />
    </tr>
  );
}

export function ScopeSelect({
  label,
  value,
  placeholder,
  options,
  onChange,
}: {
  readonly label: string;
  readonly value: DataScope | undefined;
  readonly placeholder?: string;
  readonly options: readonly DataScope[];
  readonly onChange: (scope: DataScope) => void;
}): ReactElement {
  const { t } = useTranslation();
  // Until it is used, a plain button that looks like the trigger stands in for the Select: a grid in edit mode shows
  // one per row, and mounting 50 Selects is most of what a search or entering edit mode costs.
  const [active, setActive] = useState(false);
  const items = options.map((scope) => ({
    value: scope,
    label: t(`docs.scopes.${scope.slice(4)}`),
  }));
  if (!active)
    return (
      <button
        type='button'
        role='combobox'
        aria-haspopup='listbox'
        aria-expanded={false}
        aria-label={label}
        data-slot='scope-trigger'
        className='flex h-7 w-32 items-center justify-between gap-1.5 rounded-[min(var(--radius-md),10px)] border border-input bg-transparent py-2 pr-2 pl-2.5 text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:h-10 dark:bg-input/30 dark:hover:bg-input/50'
        onClick={() => setActive(true)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setActive(true);
          }
        }}
      >
        <span className={cn('line-clamp-1', !value && 'text-muted-foreground')}>
          {value
            ? items.find((item) => item.value === value)?.label
            : placeholder}
        </span>
        <ChevronDown className='pointer-events-none size-4 shrink-0 text-muted-foreground' />
      </button>
    );
  return (
    <Select
      defaultOpen
      items={items}
      value={value ?? null}
      onValueChange={(next) => {
        if (next) onChange(next);
      }}
    >
      <SelectTrigger
        size='sm'
        className='w-32 pointer-coarse:h-10'
        aria-label={label}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/**
 * One module's row. The row itself only carries whether it is shown and its background; the cells are a memoized
 * component of their own, so the search or a filter hiding and showing rows renders the <tr> alone, not its cells.
 */
const ModuleRow = memo(function ModuleRow({
  hidden,
  ...props
}: Parameters<typeof ModuleCells>[0] & {
  readonly hidden: boolean;
}): ReactElement {
  return (
    <tr
      hidden={hidden}
      className={cn('h-10 pointer-coarse:h-11', rowBackground(props))}
    >
      <ModuleCells {...props} />
    </tr>
  );
});

const rowBackground = ({
  changed,
  selected,
}: {
  readonly changed: boolean;
  readonly selected: boolean;
}) =>
  changed
    ? 'bg-(--status-warning-background)'
    : selected
      ? 'bg-accent'
      : 'bg-card';

const ModuleCells = memo(function ModuleCells({
  module,
  access,
  changed,
  selected,
  editing,
  columns,
  firstOfGroup,
  row,
  handlers,
}: {
  readonly module: MatrixModule;
  readonly access: TypeAccess;
  readonly changed: boolean;
  readonly selected: boolean;
  readonly editing: boolean;
  readonly columns: readonly Column[];
  readonly firstOfGroup: ReadonlySet<ColumnKey>;
  readonly row: number;
  readonly handlers: GridHandlers;
}): ReactElement {
  const { t } = useTranslation();
  const level = levelOf(module, access);
  const bg = rowBackground({ changed, selected });
  const own = module.actions.filter((action) => !action.column);
  const hasView = access.actions.includes('view');
  return (
    <>
      <th
        scope='row'
        className={cn(STICKY_NAME, bg, 'border-b text-left font-normal')}
      >
        <span className='flex items-center gap-2 pr-2 pl-3'>
          <LevelSwatch level={level} />
          <button
            type='button'
            onClick={() => handlers.onOpen(module.key)}
            title={t('permissionMatrix.grid.open', { module: module.title })}
            className='flex min-w-0 flex-1 items-center text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-10'
          >
            <span className={NAME_TEXT}>{module.title}</span>
          </button>
          {module.kind === 'catalog' ? (
            <span
              title={t('permissionMatrix.panel.kinds.catalog')}
              className='rounded-sm border px-1 text-[10px] text-muted-foreground'
            >
              {t('permissionMatrix.grid.catalogTag')}
            </span>
          ) : null}
          {changed ? (
            <Pencil
              aria-label={t('permissionMatrix.changed')}
              className='size-3 shrink-0 text-(--status-warning)'
            />
          ) : null}
        </span>
      </th>
      {columns.map((column, index) => {
        const action = module.actions.find(
          (item) => item.column === column.key,
        );
        const border = firstOfGroup.has(column.key) && 'border-l';
        if (!action)
          return <td key={column.key} className={cn(cellBase, border)} />;
        const on = access.actions.includes(action.name);
        const lock = on ? undefined : lockOf(module, access, action.name);
        const name = `${module.title}: ${action.title}`;
        return (
          <td key={column.key} className={cn(cellBase, border)}>
            {editing ? (
              <button
                type='button'
                role='checkbox'
                aria-checked={on}
                aria-label={lock ? `${name}. ${t(lock)}` : name}
                title={lock ? `${action.title}: ${t(lock)}` : action.title}
                disabled={Boolean(lock)}
                data-cell={`${row}:${index}`}
                onClick={() => handlers.onToggle(module.key, action.name)}
                className='inline-flex size-10 items-center justify-center rounded-md outline-none hover:bg-(--hover) focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-40'
              >
                <CheckMark
                  state={on ? 'all' : 'none'}
                  risk={action.highRisk}
                  readOnly={false}
                />
              </button>
            ) : (
              <span
                role='img'
                aria-label={`${name}: ${t(on ? 'permissionMatrix.grid.state.all' : 'permissionMatrix.grid.state.none')}`}
                className='inline-flex size-10 items-center justify-center'
              >
                <CheckMark
                  state={on ? 'all' : 'none'}
                  risk={action.highRisk}
                  readOnly
                />
              </span>
            )}
          </td>
        );
      })}
      <td className={cn(cellBase, 'border-l px-2 py-1 text-left')}>
        {own.length ? (
          <span className='flex flex-wrap gap-1'>
            {own.map((action) => (
              <ActionToggle
                key={action.name}
                size='sm'
                label={action.title}
                on={access.actions.includes(action.name)}
                risk={action.highRisk}
                disabled={!editing}
                onToggle={() => handlers.onToggle(module.key, action.name)}
              />
            ))}
          </span>
        ) : null}
      </td>
      <td className={cn(cellBase, 'px-2 text-left')}>
        {!module.scopes.length || !access.scope ? null : editing ? (
          <ScopeSelect
            label={t('permissionMatrix.grid.setScopeFor', {
              target: module.title,
            })}
            value={access.scope}
            options={module.scopes}
            onChange={(scope) => handlers.onScope(module.key, scope)}
          />
        ) : (
          <span className='inline-flex items-center gap-1.5'>
            <ScopeMeter scope={access.scope} />
            <span aria-hidden>{t(`docs.scopes.${access.scope.slice(4)}`)}</span>
          </span>
        )}
      </td>
      <td className={cn(cellBase, 'px-2 py-1 text-left')}>
        {module.groups.length ? (
          <span className='flex flex-wrap gap-1'>
            {module.groups.map((group) => {
              const level =
                (access.groups[group.key] as GroupLevel | undefined) ??
                'hidden';
              const text = `${group.title}${level === 'hidden' ? '' : `: ${t(`docs.groupLevels.${level}`)}`}`;
              const className = cn(
                'inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-xs whitespace-nowrap pointer-coarse:h-8',
                level === 'hidden'
                  ? 'border-dashed text-muted-foreground'
                  : level === 'view'
                    ? 'border-tone-cyan-border bg-tone-cyan-surface text-tone-cyan-foreground'
                    : 'border-tone-violet-border bg-tone-violet-surface text-tone-violet-foreground',
                !hasView && 'opacity-50',
              );
              const content = (
                <>
                  {level === 'edit' ? (
                    <Pencil aria-hidden className='size-3' />
                  ) : null}
                  {text}
                  {group.highRisk ? (
                    <TriangleAlert
                      aria-hidden
                      className='size-3 text-(--status-warning)'
                    />
                  ) : null}
                </>
              );
              if (!editing || !hasView)
                return (
                  <span
                    key={group.key}
                    className={className}
                    title={
                      !hasView
                        ? t('permissionMatrix.rules.needsView')
                        : undefined
                    }
                  >
                    {content}
                  </span>
                );
              return (
                <button
                  key={group.key}
                  type='button'
                  className={cn(
                    className,
                    'outline-none hover:bg-(--hover) focus-visible:ring-3 focus-visible:ring-ring/50',
                  )}
                  title={t('permissionMatrix.grid.groupHint', {
                    group: group.title,
                    level: t(`docs.groupLevels.${level}`),
                  })}
                  onClick={() => handlers.onCycleGroup(module.key, group.key)}
                >
                  {content}
                </button>
              );
            })}
          </span>
        ) : null}
      </td>
    </>
  );
});
