import { useTranslation } from '@nocobase/i18n/client';
import {
  BookOpen,
  FileText,
  History,
  Settings2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';

import { IconTile } from '#components/icon-tile';
import { NearViewport } from '#components/near-viewport';
import { chunksOf } from '#lib/chunks-of';
import {
  ListNoMatch,
  ListPane,
  ListRow,
  ListSkeleton,
} from '#components/list-detail';
import { Button } from '#components/ui/button';
import { SegmentedButtons } from '#components/segmented-buttons';
import { matchesSearch } from '#lib/search-text';
import { cn } from 'cn';

import { roleTone } from './data.js';
import type { MatrixSection } from './matrix/modules.js';
import type { RoleSummary } from './model.js';

/** The left list of "Theo module": every module by subsystem with how many roles hold it (04-theo-module). */
export interface ModuleListProps {
  readonly sections: readonly MatrixSection[];
  /** `GET …/moduleAccess/holders`; undefined while it loads. */
  readonly holders:
    | Readonly<Record<string, { roles: readonly string[]; people: number }>>
    | undefined;
  readonly selected: string | undefined;
  readonly onPick: (key: string) => void;
}

/** Rows of the module list built per step, and the height of one (`ListRow` is `min-h-10`). */
const CHUNK = 14;
const ROW_PX = 40;

const KIND_ICON = {
  document: FileText,
  catalog: BookOpen,
  admin: Settings2,
} as const;

/**
 * The tile of a role that skips every check (mục 5): a shield on the warning ground, named "Toàn quyền hệ thống" in
 * its tooltip, with no word beside it in the list.
 */
export function PrivilegedTile({
  size = 24,
}: {
  readonly size?: 24 | 32;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span
      role='img'
      aria-label={t('permissionAdmin.role.privileged')}
      title={t('permissionAdmin.role.privileged')}
      className={cn(
        'inline-flex shrink-0 items-center justify-center bg-(--status-warning-background) text-(--status-warning)',
        size === 24
          ? 'size-6 rounded-sm [&_svg]:size-3.5'
          : 'size-8 rounded-md [&_svg]:size-4',
      )}
    >
      <ShieldAlert aria-hidden='true' />
    </span>
  );
}

/** A role's identity tile, or the privileged one. */
export function RoleTile({
  role,
  size = 24,
}: {
  readonly role: Pick<RoleSummary, 'key' | 'tone' | 'unrestricted'>;
  readonly size?: 24 | 32;
}): ReactElement {
  return role.unrestricted ? (
    <PrivilegedTile size={size} />
  ) : (
    <IconTile icon={ShieldCheck} tone={roleTone(role)} size={size} />
  );
}

/** The state label beside a privileged role's name in its header (mục 5, "Vai trò toàn quyền"). */
export function PrivilegedLabel(): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='inline-flex h-5 shrink-0 items-center rounded-full bg-(--status-warning-background) px-2 text-xs font-medium text-(--status-warning)'>
      {t('permissionAdmin.role.privileged')}
    </span>
  );
}

/**
 * The role list (mục 5): one line per role with its tile, name and how many people receive it; the Filter button
 * (Số người nhận) and "+" (Vai trò mới) beside the search; then "Theo module" and "Lịch sử chung" after a rule. The
 * search ignores accents and matches the name, code and description.
 */
export function RoleListPane({
  roles,
  selected,
  view,
  title,
  filter,
  filtered,
  onClearFilter,
  onSelect,
  onCreate,
  onRoles,
  onByModule,
  onLog,
  modules,
}: {
  /** The roles the filter keeps; undefined while loading. */
  readonly roles: readonly RoleSummary[] | undefined;
  readonly selected: string | undefined;
  /** Which entry of the foot is open, if any. */
  readonly view: 'roles' | 'byModule' | 'log';
  readonly title: (role: RoleSummary) => string;
  readonly filter: ReactNode;
  readonly filtered: boolean;
  readonly onClearFilter: () => void;
  readonly onSelect: (key: string) => void;
  readonly onCreate?: () => void;
  /** Back to the role list from "Theo module" or the general history. */
  readonly onRoles: () => void;
  readonly onByModule: () => void;
  /** Left out without "Lịch sử quyền: xem", so the entry does not show. */
  readonly onLog?: () => void;
  /** With it, "Theo module" lists modules in place of roles. */
  readonly modules?: ModuleListProps;
}): ReactElement {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const shown = (roles ?? []).filter((role) =>
    matchesSearch(
      [title(role), role.key, role.description ?? ''].join(' '),
      query,
    ),
  );
  const moduleMode = view === 'byModule' && modules !== undefined;
  return (
    <ListPane
      label={t(
        moduleMode
          ? 'permissionAdmin.page.moduleListLabel'
          : 'permissionAdmin.role.listLabel',
      )}
      search={{
        value: query,
        onSearch: setQuery,
        label: t(
          moduleMode
            ? 'permissionAdmin.page.moduleSearch'
            : 'permissionAdmin.role.search',
        ),
      }}
      filter={moduleMode ? undefined : filter}
      create={
        onCreate && !moduleMode
          ? { label: t('permissionAdmin.role.create'), onClick: onCreate }
          : undefined
      }
      below={
        <SegmentedButtons<'roles' | 'byModule'>
          ariaLabel={t('permissionAdmin.page.viewLabel')}
          className='w-full [&>label]:flex-auto [&>label]:whitespace-nowrap'
          value={view === 'byModule' ? 'byModule' : 'roles'}
          onChange={(next) => (next === 'byModule' ? onByModule() : onRoles())}
          options={[
            { value: 'roles', label: t('permissionAdmin.page.byRole') },
            { value: 'byModule', label: t('permissionAdmin.page.byModule') },
          ]}
        />
      }
      footer={
        onLog ? (
          <ListRow
            asItem={false}
            tile={<IconTile icon={History} tone='slate' size={24} />}
            label={t('permissionAdmin.page.logLink')}
            active={view === 'log'}
            onSelect={onLog}
          />
        ) : undefined
      }
    >
      {moduleMode ? (
        <ModuleRows modules={modules} query={query} />
      ) : !roles ? (
        <li>
          <ListSkeleton />
        </li>
      ) : shown.length ? (
        shown.map((role) => (
          <ListRow
            key={role.key}
            tile={<RoleTile role={role} />}
            label={title(role)}
            count={role.recipientCount}
            countLabel={t('permissionAdmin.role.peopleCount', {
              count: role.recipientCount,
            })}
            mark={
              role.riskyActions && !role.unrestricted ? (
                <span
                  role='img'
                  aria-label={t('permissionAdmin.role.risky')}
                  title={t('permissionAdmin.role.risky')}
                  className='inline-flex shrink-0 text-(--status-warning)'
                >
                  <ShieldAlert aria-hidden className='size-3.5' />
                </span>
              ) : undefined
            }
            active={view === 'roles' && role.key === selected}
            onSelect={() => onSelect(role.key)}
          />
        ))
      ) : (
        <ListNoMatch
          action={
            query || filtered ? (
              <Button
                variant='link'
                size='sm'
                className='h-auto px-0'
                onClick={() => {
                  setQuery('');
                  onClearFilter();
                }}
              >
                {t('permissionAdmin.trail.clear')}
              </Button>
            ) : undefined
          }
        >
          {t(
            roles.length || filtered
              ? 'permissionAdmin.role.noMatch'
              : 'permissionAdmin.role.emptyTitle',
          )}
        </ListNoMatch>
      )}
    </ListPane>
  );
}

function ModuleRows({
  modules,
  query,
}: {
  readonly modules: ModuleListProps;
  readonly query: string;
}): ReactElement {
  const { t } = useTranslation();
  const groups = modules.sections
    .map((section) => ({
      section,
      items: section.modules.filter((module) =>
        matchesSearch(module.haystack, query),
      ),
    }))
    .filter((group) => group.items.length);
  if (!groups.length)
    return <ListNoMatch>{t('permissionMatrix.filter.noMatch')}</ListNoMatch>;
  // Rows are built in chunks as they come near the scroll window (the list holds over a hundred modules): the
  // first chunk is built at once, the rest when scrolled near, and a built chunk stays built.
  const before = groups.reduce<number[]>(
    (acc, group) => [...acc, (acc.at(-1) ?? 0) + group.items.length],
    [0],
  );
  return (
    <>
      {groups.map(({ section, items }, groupIndex) => (
        <li key={section.key} aria-label={section.title}>
          <h3 className='px-2 pt-2 pb-0.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase'>
            {section.title}
          </h3>
          <ul>
            {chunksOf(items, CHUNK).map((part, index) => {
              const eager = (before[groupIndex] ?? 0) + index * CHUNK < CHUNK;
              return (
                <NearViewport
                  rowHeight={ROW_PX}
                  // The query is part of the key: a new search starts from the first chunk again.
                  key={`${query}:${part[0]?.key ?? index}`}
                  rows={part.length}
                  eager={eager}
                >
                  {part.map((module) => {
                    const held = modules.holders?.[module.key]?.roles.length;
                    return (
                      <ListRow
                        key={module.key}
                        tile={
                          <IconTile
                            icon={KIND_ICON[module.kind]}
                            tone='slate'
                            size={24}
                          />
                        }
                        label={module.title}
                        count={modules.holders ? (held ?? 0) : undefined}
                        countLabel={t('permissionMatrix.byModule.roleCount', {
                          count: held ?? 0,
                        })}
                        active={modules.selected === module.key}
                        onSelect={() => modules.onPick(module.key)}
                      />
                    );
                  })}
                </NearViewport>
              );
            })}
          </ul>
        </li>
      ))}
    </>
  );
}
