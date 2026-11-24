import { useTranslation } from '@nocobase/i18n/client';
import type { ColumnDef, PaginationState } from '@tanstack/react-table';
import { Building2Icon, UserRoundXIcon } from 'lucide-react';
import { useMemo, useState, type ReactElement } from 'react';

import { DataTable } from '#components/data-table';
import {
  DetailHeader,
  DetailPane,
  EmptyLine,
  TabBody,
  TabToolbar,
} from '#components/list-detail';
import { IconTile } from '#components/icon-tile';
import { OrgUnitPicker } from '#components/org-unit-picker';
import { PendingButton } from '#components/pending-button';
import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Field, FieldLabel } from '#components/ui/field';
import { buildListPath, useListData } from '#hooks/use-list-data';

import { SettingsError } from '../shared.js';
import { useMembershipEditor } from './membership.js';
import {
  orgErrorKey,
  PHONE_FULL_SCREEN,
  TOUCH_BUTTONS,
  unitTone,
  type OrgPersonRef,
  type OrgTree,
  type PeoplePage,
  type PersonHit,
} from './model.js';

const PAGE_SIZE = 50;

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
  const { t } = useTranslation();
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
  const [adding, setAdding] = useState<readonly PersonHit[] | null>(null);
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
        meta: { label: t('org.membersTab.person') },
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
            <span className='truncate'>{row.original.name}</span>
          </button>
        ),
      },
      {
        id: 'username',
        accessorFn: (row) => row.username,
        header: t('org.noUnit.username'),
        meta: { label: t('org.noUnit.username') },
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
              meta: { label: t('org.members.email') },
              enableSorting: false,
              cell: ({ row }: { row: { original: PersonHit } }) => (
                <span className='text-muted-foreground'>
                  {row.original.email ?? ''}
                </span>
              ),
            } satisfies ColumnDef<PersonHit>,
          ]
        : []),
    ],
    [t, canEdit, onPerson],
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
      <TabToolbar
        search={{
          value: search,
          onSearch: (value) => {
            setSearch(value);
            setPage((current) => ({ ...current, pageIndex: 0 }));
          },
          label: t('org.noUnit.search'),
          debounceMs: 250,
        }}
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
                      setAdding(selected.map((row) => row.original));
                    },
                  },
                ]
              : undefined
          }
        />
      </TabBody>
      <Dialog
        open={adding !== null}
        onOpenChange={(next) => {
          if (!next && !editor.busy) setAdding(null);
        }}
      >
        <DialogContent className={`${PHONE_FULL_SCREEN} ${TOUCH_BUTTONS}`}>
          <DialogHeader>
            <DialogTitle>
              {t('org.noUnit.addTitle', { count: adding?.length ?? 0 })}
            </DialogTitle>
            <DialogDescription>
              {t('org.noUnit.addDescription')}
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor='org-no-unit-target'>
              {t('org.noUnit.target')}
            </FieldLabel>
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
          </Field>
          <DialogFooter>
            <Button
              variant='outline'
              disabled={editor.busy}
              onClick={() => setAdding(null)}
            >
              {t('actions.cancel')}
            </Button>
            <PendingButton busy={editor.busy} disabled={!target} onClick={add}>
              {t('org.noUnit.addConfirm', { count: adding?.length ?? 0 })}
            </PendingButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {editor.dialogs}
    </DetailPane>
  );
}
