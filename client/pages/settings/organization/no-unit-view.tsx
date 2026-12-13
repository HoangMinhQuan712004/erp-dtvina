import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, PaginationState } from '@tanstack/react-table';
import { Building2Icon, UserRoundXIcon } from 'lucide-react';
import { useCallback, useMemo, useState, type ReactElement } from 'react';

import {
  DataTable,
  DataTableSearch,
  type DataTableCardParts,
} from '#components/data-table';
import {
  DetailHeader,
  DetailPane,
  EmptyLine,
  TabBody,
} from '#components/list-detail';
import { IconTile } from '#components/icon-tile';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { FormField, MoveDialog } from '#components/overlay';
import { PersonAvatar } from '#components/person-avatar';
import { ToneChip } from '#components/tone-chip';
import { Button } from '#components/ui/button';
import { buildListPath, useListData } from '#hooks/use-list-data';

import { PeopleChipsField, type ChipPerson } from '../people-chips-field.js';
import { SettingsError } from '../shared.js';
import { DEFAULT_ROLE, formatDate } from '../user-admin/model.js';
import { useMembershipEditor } from './membership.js';
import {
  orgErrorKey,
  unitTone,
  type OrgPersonRef,
  type OrgTree,
  type PeoplePage,
  type PersonHit,
} from './model.js';

const PAGE_SIZE = 50;

/** The names of the roles given to a person, in the language of the page; the key stands for a role without a name. */
function roleNames(
  person: PersonHit,
  t: (key: string, options?: Record<string, unknown>) => string,
): string[] {
  return (person.roles ?? [])
    .filter((role) => role.key !== DEFAULT_ROLE)
    .map((role) =>
      role.title === undefined
        ? role.key
        : typeof role.title === 'string'
          ? role.title
          : t(role.title.key, { ns: role.title.ns, defaultValue: role.key }),
    );
}

/**
 * "Người chưa có đơn vị" (organization-ui.md, mục 5 "Cây": the tree's foot): enabled people in no unit, by name, 50 a
 * page from `GET /org/people?noUnit=true`, searchable by name and username. An editor selects several and puts them in
 * a unit with "Thêm vào đơn vị…" (the membership editor, so it saves at once with Hoàn tác); a name opens the person's
 * sheet. A reader sees the list without selection and without addresses.
 */
export function NoUnitView({
  tree,
  canEdit,
  onPerson,
  onBack,
  onChanged,
}: {
  readonly tree: OrgTree;
  readonly canEdit: boolean;
  readonly onPerson: (person: OrgPersonRef) => void;
  /** A phone's way back to the tree. */
  readonly onBack?: () => void;
  readonly onChanged: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  });
  const path = buildListPath('org/people', {
    noUnit: 'true',
    q: search.trim(),
    limit: PAGE_SIZE,
    offset: page.pageIndex * PAGE_SIZE,
  });
  const request = useListData<PeoplePage>(path, true);
  const editor = useMembershipEditor({
    onChanged: () => {
      request.reload();
      onChanged();
    },
  });
  const [adding, setAdding] = useState<readonly ChipPerson[] | null>(null);
  const [target, setTarget] = useState<{ id: string; title: string } | null>(
    null,
  );
  const rows = request.data?.data ?? [];
  const hasMore = request.data?.meta?.hasMore ?? false;
  // The server counts no total; a last page tells it exactly, otherwise at least what was paged through.
  const known = page.pageIndex * PAGE_SIZE + rows.length;
  const total = hasMore ? undefined : known;

  const columns = useMemo<ColumnDef<PersonHit>[]>(
    () => [
      {
        id: 'name',
        accessorFn: (row) => row.name,
        header: t('org.membersTab.person'),
        // A name is never cut (rule 22): the column keeps 13rem and wraps in two lines before it scrolls (kc4).
        meta: {
          label: t('org.membersTab.person'),
          wrap: true,
          minWidth: 208,
          fitWidth: 260,
        },
        enableHiding: false,
        enableSorting: false,
        cell: ({ row }) => (
          <button
            type='button'
            className='flex min-w-0 items-center gap-2 text-left underline-offset-4 hover:underline'
            title={row.original.email ?? undefined}
            onClick={() =>
              onPerson({
                id: row.original.id,
                name: row.original.name,
                email: row.original.email,
                disabled: row.original.disabled,
              })
            }
          >
            <PersonAvatar
              id={row.original.id}
              name={row.original.name}
              size={24}
              decorative
            />
            <span className='line-clamp-2 break-words'>
              {row.original.name}
            </span>
          </button>
        ),
      },
      {
        id: 'username',
        accessorFn: (row) => row.username,
        header: t('org.noUnit.username'),
        // Left out first when the pane is narrow (kc4: squeezing it cut the name and the button with "…").
        meta: { label: t('org.noUnit.username'), autoHide: 2, fitWidth: 130 },
        enableSorting: false,
        cell: ({ row }) => (
          <span className='text-muted-foreground'>{row.original.username}</span>
        ),
      },
      ...(canEdit
        ? [
            {
              id: 'email',
              accessorFn: (row: PersonHit) => row.email ?? '',
              header: t('org.members.email'),
              meta: {
                label: t('org.members.email'),
                autoHide: 1,
                fitWidth: 180,
              },
              enableSorting: false,
              cell: ({ row }: { row: { original: PersonHit } }) => (
                <span className='text-muted-foreground'>
                  {row.original.email ?? ''}
                </span>
              ),
            } satisfies ColumnDef<PersonHit>,
          ]
        : []),
      {
        // The roles given to them directly, by their full names (a name is never cut: rule 22 of the record layout).
        id: 'roles',
        accessorFn: (row) => roleNames(row, t).join(', '),
        header: t('org.noUnit.roles'),
        meta: {
          label: t('org.noUnit.roles'),
          wrap: true,
          minWidth: 200,
          fitWidth: 200,
        },
        enableSorting: false,
        cell: ({ row }) => {
          const names = roleNames(row.original, t);
          return names.length ? (
            <span className='break-words whitespace-normal'>
              {names.join(', ')}
            </span>
          ) : (
            <span className='text-muted-foreground'>
              {t('org.noUnit.noRole')}
            </span>
          );
        },
      },
      {
        id: 'createdAt',
        accessorFn: (row) => row.createdAt ?? '',
        header: t('org.noUnit.createdAt'),
        meta: { label: t('org.noUnit.createdAt'), autoHide: 3, fitWidth: 100 },
        enableSorting: false,
        cell: ({ row }) => (
          <span
            className='whitespace-nowrap text-muted-foreground'
            title={formatDate(row.original.createdAt, i18n.language, true)}
          >
            {formatDate(row.original.createdAt, i18n.language)}
          </span>
        ),
      },
      // One person at a time: the same dialog the bulk button opens, for this row only (UI audit 2026-12-13, "dễ tìm").
      ...(canEdit
        ? ([
            {
              id: 'actions',
              header: () => (
                <span className='sr-only'>{t('org.members.actions')}</span>
              ),
              // Room for the whole button (icon, "Thêm vào đơn vị", padding) and the cell's own padding.
              meta: { minWidth: 192, fitWidth: 192 },
              enableSorting: false,
              enableHiding: false,
              cell: ({ row }) => (
                <Button
                  variant='outline'
                  size='sm'
                  className='whitespace-nowrap'
                  aria-label={t('org.noUnit.addOne', {
                    name: row.original.name,
                  })}
                  onClick={() => {
                    setTarget(null);
                    setAdding([
                      { id: row.original.id, name: row.original.name },
                    ]);
                  }}
                >
                  <Building2Icon aria-hidden />
                  {t('org.noUnit.addTo')}
                </Button>
              ),
            },
          ] satisfies ColumnDef<PersonHit>[])
        : []),
    ],
    [t, i18n.language, canEdit, onPerson],
  );

  // A phone shows each person as a card (components.md, "Phone lists give renderCard"): the tick and the name in the
  // title row, the details named under it, and the whole "Thêm vào đơn vị" button at the bottom.
  const renderCard = useCallback(
    (row: { readonly original: PersonHit }, card: DataTableCardParts) => {
      const names = roleNames(row.original, t);
      const details = [
        ...(canEdit && row.original.email
          ? [['email', t('org.members.email'), row.original.email] as const]
          : []),
        ['username', t('org.noUnit.username'), row.original.username] as const,
        [
          'roles',
          t('org.noUnit.roles'),
          names.length ? names.join(', ') : t('org.noUnit.noRole'),
        ] as const,
        [
          'createdAt',
          t('org.noUnit.createdAt'),
          formatDate(row.original.createdAt, i18n.language),
        ] as const,
      ];
      return (
        <div className='flex flex-col gap-2 rounded-lg border bg-card p-3 text-sm'>
          <div className='flex items-center gap-2'>
            {card.select}
            <button
              type='button'
              className='flex min-w-0 flex-1 items-center gap-2 text-left font-semibold underline-offset-4 hover:underline pointer-coarse:min-h-11'
              onClick={() =>
                onPerson({
                  id: row.original.id,
                  name: row.original.name,
                  email: row.original.email,
                  disabled: row.original.disabled,
                })
              }
            >
              <PersonAvatar
                id={row.original.id}
                name={row.original.name}
                size={24}
                decorative
              />
              <span className='min-w-0 break-words'>{row.original.name}</span>
            </button>
          </div>
          <dl className='grid gap-1'>
            {details.map(([key, label, value]) => (
              <div key={key} className='flex items-baseline gap-3'>
                <dt className='w-24 shrink-0 text-xs text-muted-foreground'>
                  {label}
                </dt>
                <dd className='min-w-0 flex-1 break-words'>{value}</dd>
              </div>
            ))}
          </dl>
          {card.actions ? <div className='pt-1'>{card.actions}</div> : null}
        </div>
      );
    },
    [t, i18n.language, canEdit, onPerson],
  );

  const message = orgErrorKey(editor.error);
  const add = () => {
    if (!adding || !target) return;
    void editor
      .add(
        target,
        adding.map((row) => ({ id: row.id, name: row.name })),
        // Their first unit becomes their primary one.
        { primary: true, title: '' },
      )
      .then((added) => {
        if (!added) return;
        setAdding(null);
        setTarget(null);
      });
  };

  return (
    <DetailPane label={t('org.noUnit.title')}>
      <DetailHeader
        tile={<IconTile icon={UserRoundXIcon} tone='slate' size={32} />}
        title={t('org.noUnit.title')}
        description={t('org.noUnit.description')}
        switchLabel={t('org.head.switch')}
        back={
          onBack
            ? { label: t('org.detail.backToTree'), onClick: onBack }
            : undefined
        }
      />
      <TabBody>
        {message ? (
          <p role='alert' className='text-sm text-destructive'>
            {t(message)}
          </p>
        ) : (
          <SettingsError error={editor.error} inline />
        )}
        <DataTable<PersonHit>
          tableId='settings.org.noUnit'
          columns={columns}
          data={rows}
          cardsBelow='md'
          renderCard={renderCard}
          // The search lives in the table's toolbar so a phone gets "Chọn nhiều" there: cards carry no checkbox until a
          // person asks (data-table.tsx `selectOnDemand`), the table keeps its checkbox column.
          search={
            <div className='w-full sm:w-72'>
              <DataTableSearch
                value={search}
                onSearch={(value) => {
                  setSearch(value);
                  setPage((current) => ({ ...current, pageIndex: 0 }));
                }}
                label={t('org.noUnit.search')}
                debounceMs={250}
              />
            </div>
          }
          selectOnDemand
          getRowId={(row) => row.id}
          manualPagination
          rowCount={total}
          paginationState={page}
          onPaginationChange={setPage}
          pageSize={PAGE_SIZE}
          pageSizeOptions={[PAGE_SIZE]}
          pageBounds={{
            hasPrevious: page.pageIndex > 0,
            hasNext: hasMore,
            countCapped: total === undefined,
          }}
          loading={!request.data && !request.error ? true : undefined}
          loadingIdentity={path}
          onRetry={request.reload}
          filtered={search.trim() !== ''}
          onClearFilters={() => setSearch('')}
          emptyState={<EmptyLine>{t('org.noUnit.empty')}</EmptyLine>}
          noResultsState={
            <EmptyLine
              action={
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => setSearch('')}
                >
                  {t('org.tree.clearFilters')}
                </Button>
              }
            >
              {t('org.noUnit.noMatch')}
            </EmptyLine>
          }
          bulkActions={
            canEdit
              ? () => [
                  {
                    key: 'addTo',
                    label: t('org.noUnit.addTo'),
                    icon: Building2Icon,
                    onSelect: (selected) => {
                      setTarget(null);
                      setAdding(
                        selected.map((row) => ({
                          id: row.original.id,
                          name: row.original.name,
                        })),
                      );
                    },
                  },
                ]
              : undefined
          }
        />
      </TabBody>
      <MoveDialog
        open={adding !== null}
        onClose={() => setAdding(null)}
        busy={editor.busy}
        eyebrow={t('org.noUnit.dialogEyebrow')}
        title={t('org.noUnit.addTitle', { count: adding?.length ?? 0 })}
        subjects={(adding ?? []).map((row) => ({
          id: row.id,
          name: row.name,
        }))}
        subjectsDescription={t('org.noUnit.addDescription')}
        subjectsField={
          <PeopleChipsField
            label={t('usersRedo.peopleField.label', {
              count: adding?.length ?? 0,
            })}
            people={adding ?? []}
            disabled={editor.busy}
            onChange={setAdding}
          />
        }
        target={
          <FormField id='org-no-unit-target' label={t('org.noUnit.target')}>
            <OrgUnitPicker
              id='org-no-unit-target'
              label={t('org.noUnit.target')}
              value={target?.id ?? null}
              valueLabel={target?.title}
              toneOf={(unitId) => unitTone(tree, unitId)}
              disabled={editor.busy}
              onChange={(next, option) =>
                setTarget(
                  next ? { id: next, title: option?.title ?? next } : null,
                )
              }
            />
          </FormField>
        }
        preview={
          target
            ? {
                to: (
                  <ToneChip
                    tone={unitTone(tree, target.id)}
                    icon={Building2Icon}
                  >
                    {target.title}
                  </ToneChip>
                ),
              }
            : undefined
        }
        footer={{
          primary: {
            label: t('org.noUnit.addConfirm', { count: adding?.length ?? 0 }),
            busy: editor.busy,
            disabled: !target || !adding?.length,
            onClick: add,
          },
        }}
      />
      {editor.dialogs}
    </DetailPane>
  );
}
