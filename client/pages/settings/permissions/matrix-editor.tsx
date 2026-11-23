import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, Row, Table } from '@tanstack/react-table';
import { CircleHelp, FileStack, Pencil, ShieldAlert } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactElement } from 'react';

import { DataTable, type DataTableBulkAction } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import { PendingButton } from '#components/pending-button';
import { Alert, AlertDescription, AlertTitle } from '#components/ui/alert';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverHeader,
  PopoverTitle,
  PopoverTrigger,
} from '#components/ui/popover';
import { Tabs, TabsList, TabsTrigger } from '#components/ui/tabs';

import { matchesSearch } from '#lib/search-text';

import { AdminSection } from './admin-section.js';
import { useActionLabel, type AdminItem } from './data.js';
import { rolePath } from './data.js';
import type { Go } from './index.js';
import {
  AccessCell,
  ActionsPopover,
  ChangedBadge,
  GroupsCell,
  ScopeCell,
} from './matrix-cells.js';
import {
  accessOf,
  changedKeys,
  cycleGroup,
  errorKey,
  grantedCount,
  isConflict,
  lockedReason,
  matrixToSave,
  STANDARD_DOCUMENT_ACTIONS,
  subsystemsOf,
  toggleAction,
  withLevel,
  withScope,
  type Catalog,
  type CatalogType,
  type DataScope,
  type RoleDetail,
  type RoleMatrix,
  type TypeAccess,
} from './model.js';

export const ADMIN_SUBSYSTEM = 'admin';

export interface MatrixEditorProps {
  readonly catalog: Catalog;
  readonly role: RoleDetail;
  readonly adminItems: readonly AdminItem[];
  readonly canEdit: boolean;
  readonly params: URLSearchParams;
  /** Navigation that keeps the draft: subsystem and view only. */
  readonly safeGo: Go;
  readonly onDirty: (dirty: boolean, busy: boolean) => void;
  readonly onSaved: (role: RoleDetail) => void;
  readonly onReload: () => void;
  /** The page calls this when the user chose to discard on a guarded navigation. */
  readonly registerDiscard: (discard: (() => void) | undefined) => void;
}

/**
 * The Quyền sub-tab of a role (permissions.md, mục 4): subsystem buttons, then the catalogs and documents of the
 * chosen subsystem as two tables, Gọn or Từng thao tác, or the administration items. The draft is kept across
 * subsystems and views and saved in one request with the revision it was loaded at.
 */
export function MatrixEditor({
  catalog,
  role,
  adminItems,
  canEdit,
  params,
  safeGo,
  onDirty,
  onSaved,
  onReload,
  registerDiscard,
}: MatrixEditorProps): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [draft, setDraft] = useState<RoleMatrix>(role.matrix);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>();
  const [conflict, setConflict] = useState(false);
  const [search, setSearch] = useState('');

  const changed = useMemo(
    () => changedKeys(role.matrix, draft),
    [role.matrix, draft],
  );
  const dirty = changed.size > 0;
  useEffect(() => onDirty(dirty, saving), [dirty, saving, onDirty]);
  // Leaving this view (another sub-tab, role or tab) ends its draft.
  useEffect(() => () => onDirty(false, false), [onDirty]);
  useEffect(() => {
    registerDiscard(() => setDraft(role.matrix));
    return () => registerDiscard(undefined);
  }, [registerDiscard, role.matrix]);

  const subsystems = useMemo(() => subsystemsOf(catalog), [catalog]);
  const requested = params.get('subsystem');
  const current =
    requested === ADMIN_SUBSYSTEM ||
    subsystems.some((item) => item.key === requested)
      ? requested!
      : (subsystems[0]?.key ?? ADMIN_SUBSYSTEM);
  const view = params.get('view') === 'actions' ? 'actions' : 'compact';
  const editable = canEdit && !saving;

  const setAccess = (type: CatalogType, next: TypeAccess) =>
    setDraft((old) => ({
      ...old,
      documents: { ...old.documents, [type.key]: next },
    }));

  const save = async () => {
    setSaving(true);
    setError(undefined);
    try {
      const saved = await api.request<{ data: RoleDetail }>({
        path: rolePath(role.key),
        method: 'PUT',
        json: {
          expectedRevision: role.revision ?? '',
          matrix: matrixToSave(catalog, draft),
        },
      });
      toaster.show({
        type: 'success',
        title: t('permissionAdmin.matrix.saved'),
      });
      onSaved(saved.data);
    } catch (next) {
      if (isConflict(next)) setConflict(true);
      else setError(next);
    } finally {
      setSaving(false);
    }
  };

  const subsystem = subsystems.find((item) => item.key === current);
  // Accents and case ignored, as everywhere else (UX review F6: "cong no" finds "Công nợ").
  const visible = (subsystem?.types ?? []).filter((type) =>
    matchesSearch(
      `${t(type.title, { defaultValue: type.title })} ${type.key}`,
      search,
    ),
  );
  const adminChanged = [...changed].some((key) => key.startsWith('admin:'));

  return (
    <div className='flex flex-col gap-4 pb-20'>
      {role.unrestricted ? (
        <Alert>
          <ShieldAlert />
          <AlertDescription>
            {t('permissionAdmin.role.unrestricted')}
          </AlertDescription>
        </Alert>
      ) : !role.editable ? (
        <Alert>
          <AlertDescription>
            {t('permissionAdmin.role.protected')}
          </AlertDescription>
        </Alert>
      ) : !canEdit ? (
        <Alert>
          <AlertDescription>
            {t('permissionAdmin.role.readOnly')}
          </AlertDescription>
        </Alert>
      ) : null}
      {conflict ? (
        <Alert variant='destructive'>
          <AlertTitle>{t('permissionAdmin.matrix.conflict')}</AlertTitle>
          <AlertDescription>
            {t('permissionAdmin.matrix.conflictDescription')}
            <Button variant='outline' size='sm' onClick={onReload}>
              {t('permissionAdmin.matrix.reload')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div
        role='group'
        aria-label={t('permissionAdmin.matrix.subsystem')}
        className='flex flex-wrap gap-2'
      >
        {subsystems.map((item) => {
          const itemChanged = item.types.some((type) =>
            changed.has(`doc:${type.key}`),
          );
          return (
            <Button
              key={item.key}
              size='sm'
              variant={item.key === current ? 'secondary' : 'ghost'}
              aria-pressed={item.key === current}
              onClick={() => safeGo({ subsystem: item.key })}
            >
              {t(`docs.subsystems.${item.key}`, { defaultValue: item.key })}
              <span className='text-muted-foreground tabular-nums'>
                {grantedCount(item, draft)}/{item.types.length}
              </span>
              {itemChanged ? (
                <>
                  <Pencil aria-hidden />
                  <span className='sr-only'>
                    {t('permissionAdmin.matrix.changed')}
                  </span>
                </>
              ) : null}
            </Button>
          );
        })}
        <Button
          size='sm'
          variant={current === ADMIN_SUBSYSTEM ? 'secondary' : 'ghost'}
          aria-pressed={current === ADMIN_SUBSYSTEM}
          onClick={() => safeGo({ subsystem: ADMIN_SUBSYSTEM })}
        >
          {t('permissionAdmin.matrix.admin')}
          {adminChanged ? (
            <>
              <Pencil aria-hidden />
              <span className='sr-only'>
                {t('permissionAdmin.matrix.changed')}
              </span>
            </>
          ) : null}
        </Button>
      </div>

      {/* No document type yet (access-redesign.md): say so where the rows will be; Quản trị above still works. */}
      {!subsystems.length ? (
        <EmptyState
          icon={FileStack}
          tone='violet'
          className='rounded-lg border py-8'
          title={t('permissionAdmin.matrix.noTypes')}
          description={t('permissionAdmin.matrix.noTypesDescription')}
        />
      ) : null}
      {current === ADMIN_SUBSYSTEM ? (
        <AdminSection
          items={adminItems}
          matrix={draft}
          saved={role.matrix}
          disabled={!editable || !role.editable}
          onChange={setDraft}
        />
      ) : !subsystems.length ? null : (
        <>
          <div className='flex flex-col gap-2 sm:flex-row sm:items-center'>
            <Input
              type='search'
              className='sm:max-w-64'
              value={search}
              placeholder={t('permissionAdmin.matrix.search')}
              aria-label={t('permissionAdmin.matrix.search')}
              onChange={(event) => setSearch(event.target.value)}
            />
            <Tabs
              value={view}
              onValueChange={(next) =>
                safeGo({ view: next === 'actions' ? 'actions' : undefined })
              }
            >
              <TabsList aria-label={t('permissionAdmin.matrix.viewMode')}>
                <TabsTrigger value='compact'>
                  {t('permissionAdmin.matrix.compact')}
                </TabsTrigger>
                <TabsTrigger value='actions'>
                  {t('permissionAdmin.matrix.perAction')}
                </TabsTrigger>
              </TabsList>
            </Tabs>
            <ScopeHelp />
          </div>
          {visible.length ? (
            (['catalog', 'document'] as const).map((kind) => {
              const rows = visible.filter((type) => type.kind === kind);
              return rows.length ? (
                <section key={kind} className='flex flex-col gap-2'>
                  <h2 className='text-sm font-semibold'>
                    {t(
                      kind === 'catalog'
                        ? 'permissionAdmin.matrix.catalogs'
                        : 'permissionAdmin.matrix.documents',
                    )}
                  </h2>
                  <TypeTable
                    tableId={`settings.permissions.${kind}.${view}`}
                    kind={kind}
                    types={rows}
                    draft={draft}
                    changed={changed}
                    view={view}
                    disabled={!editable || !role.editable}
                    onChange={setAccess}
                  />
                </section>
              ) : null;
            })
          ) : (
            <p className='text-sm text-muted-foreground'>
              {t('permissionAdmin.matrix.noMatch')}
            </p>
          )}
        </>
      )}

      {error ? (
        <Alert variant='destructive'>
          <AlertDescription>
            {t(errorKey(error) ?? 'settings.failed')}
          </AlertDescription>
        </Alert>
      ) : null}

      {canEdit && role.editable && dirty ? (
        <div className='sticky bottom-0 z-10 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-lg sm:border'>
          <span className='mr-auto text-sm' aria-live='polite'>
            {t('permissionAdmin.matrix.changes', { count: changed.size })}
          </span>
          <Button
            variant='outline'
            disabled={saving}
            onClick={() => {
              // One step (UX review F25): the draft goes at once, and the toast offers to bring it back.
              const kept = draft;
              setDraft(role.matrix);
              const id = `matrix-discard:${role.key}`;
              toaster.show({
                id,
                type: 'info',
                title: t('permissionAdmin.matrix.discarded', {
                  count: changed.size,
                }),
                action: {
                  label: t('permissionAdmin.matrix.undoDiscard'),
                  onClick: () => {
                    setDraft(kept);
                    toaster.close(id);
                  },
                },
              });
            }}
          >
            {t('permissionAdmin.matrix.discard')}
          </Button>
          <PendingButton
            busy={saving}
            disabled={conflict}
            onClick={() => void save()}
          >
            {t('permissionAdmin.matrix.save')}
          </PendingButton>
        </div>
      ) : null}
    </div>
  );
}

function ScopeHelp(): ReactElement {
  const { t } = useTranslation();
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant='ghost' size='sm' className='self-start sm:ml-auto'>
            <CircleHelp aria-hidden />
            {t('permissionAdmin.matrix.scopeHelp')}
          </Button>
        }
      />
      <PopoverContent className='w-80'>
        <PopoverHeader>
          <PopoverTitle>
            {t('permissionAdmin.matrix.scopeHelpTitle')}
          </PopoverTitle>
        </PopoverHeader>
        <ul className='flex flex-col gap-2 text-sm'>
          <li>{t('permissionAdmin.matrix.scopeHelpAll')}</li>
          <li>{t('permissionAdmin.matrix.scopeHelpUnit')}</li>
          <li>{t('permissionAdmin.matrix.scopeHelpPersonal')}</li>
        </ul>
        <p className='text-sm text-muted-foreground'>
          {t('permissionAdmin.matrix.scopeHelpExample')}
        </p>
      </PopoverContent>
    </Popover>
  );
}

interface TypeTableProps {
  readonly tableId: string;
  /** Names the first column: "Loại chứng từ" over documents, "Danh mục" over catalogs (access-redesign.md). */
  readonly kind: 'catalog' | 'document';
  readonly types: readonly CatalogType[];
  readonly draft: RoleMatrix;
  readonly changed: ReadonlySet<string>;
  readonly view: 'compact' | 'actions';
  readonly disabled: boolean;
  readonly onChange: (type: CatalogType, next: TypeAccess) => void;
}

/** Rows a column toggle or a bulk action applies to: the selected rows, or every visible row when none is selected. */
const targetRows = (table: Table<CatalogType>): readonly Row<CatalogType>[] => {
  const selected = table.getSelectedRowModel().rows;
  return selected.length ? selected : table.getRowModel().rows;
};

function TypeTable({
  tableId,
  kind,
  types,
  draft,
  changed,
  view,
  disabled,
  onChange,
}: TypeTableProps): ReactElement {
  const { t } = useTranslation();
  const label = useActionLabel();
  const cell = (type: CatalogType) => ({
    type,
    access: accessOf(draft, type.key),
    disabled,
    onChange: (next: TypeAccess) => onChange(type, next),
  });
  const typeLabel = t(
    kind === 'catalog'
      ? 'permissionAdmin.matrix.catalogColumn'
      : 'permissionAdmin.matrix.typeColumn',
  );
  const moduleColumn: ColumnDef<CatalogType> = {
    id: 'module',
    header: typeLabel,
    meta: { label: typeLabel },
    enableHiding: false,
    cell: ({ row }) => (
      <div className='flex min-w-40 flex-col items-start gap-1'>
        <span className='font-medium'>
          {t(row.original.title, { defaultValue: row.original.title })}
        </span>
        {changed.has(`doc:${row.original.key}`) ? <ChangedBadge /> : null}
      </div>
    ),
  };
  const scopeColumn: ColumnDef<CatalogType> = {
    id: 'scope',
    header: t('permissionAdmin.matrix.scope'),
    meta: { label: t('permissionAdmin.matrix.scope') },
    cell: ({ row }) => <ScopeCell {...cell(row.original)} />,
  };
  // Nhóm thông tin in both views (access-redesign.md, "Tab Quyền").
  const groupsColumn: ColumnDef<CatalogType> = {
    id: 'groups',
    header: t('permissionAdmin.matrix.groups'),
    meta: { label: t('permissionAdmin.matrix.groups') },
    cell: ({ row }) => (
      <GroupsCell {...cell(row.original)} cycle={cycleGroup} />
    ),
  };
  const standard = STANDARD_DOCUMENT_ACTIONS.filter((name) =>
    types.some((type) => type.actions.some((action) => action.name === name)),
  );
  const columns: ColumnDef<CatalogType>[] =
    view === 'compact'
      ? [
          moduleColumn,
          {
            id: 'access',
            header: t('permissionAdmin.matrix.access'),
            meta: { label: t('permissionAdmin.matrix.access') },
            cell: ({ row }) => <AccessCell {...cell(row.original)} />,
          },
          scopeColumn,
          groupsColumn,
        ]
      : [
          moduleColumn,
          ...standard.map((name): ColumnDef<CatalogType> => ({
            id: `action:${name}`,
            meta: { label: label(undefined, name) },
            enableSorting: false,
            header: ({ table }) => (
              <Button
                variant='ghost'
                size='xs'
                disabled={disabled}
                title={t('permissionAdmin.matrix.toggleColumn', {
                  action: label(undefined, name),
                  target: t(
                    table.getSelectedRowModel().rows.length
                      ? 'permissionAdmin.matrix.targetSelected'
                      : 'permissionAdmin.matrix.targetAll',
                  ),
                })}
                onClick={() => {
                  const rows = targetRows(table).filter((row) =>
                    row.original.actions.some((action) => action.name === name),
                  );
                  const on = rows.some(
                    (row) =>
                      !accessOf(draft, row.original.key).actions.includes(name),
                  );
                  for (const row of rows) {
                    const access = accessOf(draft, row.original.key);
                    if (on && lockedReason(access, name)) continue;
                    onChange(
                      row.original,
                      toggleAction(row.original, access, name, on),
                    );
                  }
                }}
              >
                {label(undefined, name)}
              </Button>
            ),
            cell: ({ row }) => {
              const type = row.original;
              if (!type.actions.some((action) => action.name === name))
                return null;
              const access = accessOf(draft, type.key);
              const checked = access.actions.includes(name);
              const locked = lockedReason(access, name);
              return (
                <Checkbox
                  checked={checked}
                  disabled={disabled || (!checked && Boolean(locked))}
                  aria-label={`${label(type, name)} ${t(type.title, { defaultValue: type.title })}${locked && !checked ? `. ${t(locked)}` : ''}`}
                  title={locked && !checked ? t(locked) : undefined}
                  onCheckedChange={(next) =>
                    onChange(
                      type,
                      toggleAction(type, access, name, next === true),
                    )
                  }
                />
              );
            },
          })),
          {
            id: 'own',
            header: t('permissionAdmin.matrix.customActions'),
            meta: { label: t('permissionAdmin.matrix.customActions') },
            cell: ({ row }) => {
              const own = row.original.actions
                .filter((action) => !action.standard)
                .map((action) => action.name);
              if (!own.length) return null;
              const access = accessOf(draft, row.original.key);
              const count = access.actions.filter((name) =>
                own.includes(name),
              ).length;
              return (
                <ActionsPopover
                  {...cell(row.original)}
                  only={own}
                  trigger={
                    <Button variant='outline' size='xs'>
                      {t('permissionAdmin.matrix.customCount', { count })}
                    </Button>
                  }
                />
              );
            },
          },
          scopeColumn,
          groupsColumn,
        ];

  const bulkActions = (): readonly DataTableBulkAction<CatalogType>[] =>
    disabled
      ? []
      : [
          ...(['none', 'view', 'full'] as const).map((level) => ({
            key: `access:${level}`,
            label: `${t('permissionAdmin.matrix.setAccess')}: ${t(`permissionAdmin.matrix.level.${level}`)}`,
            onSelect: (rows: readonly Row<CatalogType>[]) => {
              for (const row of rows)
                onChange(
                  row.original,
                  withLevel(
                    row.original,
                    accessOf(draft, row.original.key),
                    level,
                  ),
                );
            },
          })),
          ...(['erp.all', 'erp.unit', 'erp.personal'] as const).map(
            (scope: DataScope) => ({
              key: `scope:${scope}`,
              label: `${t('permissionAdmin.matrix.setScope')}: ${t(`docs.scopes.${scope.slice(4)}`)}`,
              onSelect: (rows: readonly Row<CatalogType>[]) => {
                for (const row of rows)
                  onChange(
                    row.original,
                    withScope(
                      row.original,
                      accessOf(draft, row.original.key),
                      scope,
                    ),
                  );
              },
            }),
          ),
        ];

  return (
    <DataTable<CatalogType>
      tableId={tableId}
      columns={columns}
      data={types}
      getRowId={(row) => row.key}
      pagination={false}
      bulkActions={bulkActions}
      actionsColumnId={null}
      renderCard={(row) => {
        const props = cell(row.original);
        return (
          <div className='flex flex-col gap-2'>
            <div className='flex flex-wrap items-center gap-2'>
              <span className='font-medium'>
                {t(row.original.title, { defaultValue: row.original.title })}
              </span>
              {changed.has(`doc:${row.original.key}`) ? <ChangedBadge /> : null}
            </div>
            <div className='flex flex-wrap items-start gap-2'>
              <AccessCell {...props} />
              <ScopeCell {...props} />
            </div>
            <GroupsCell {...props} cycle={cycleGroup} />
          </div>
        );
      }}
    />
  );
}
