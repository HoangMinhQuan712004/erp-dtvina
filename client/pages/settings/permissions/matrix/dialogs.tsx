import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { ShieldCheck, Undo2 } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { IconTile } from '#components/icon-tile';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Input } from '#components/ui/input';
import { matchesSearch } from '#lib/search-text';

import { roleTone } from '../data.js';
import { EMPTY_ACCESS, type DataScope, type RoleSummary } from '../model.js';
import {
  changeOf,
  levelOf,
  type ColumnKey,
  type Draft,
  type MatrixModule,
} from './modules.js';
import { ActionToggle, LevelSwatch, Segmented } from './parts.js';

/** Dialogs of the matrix are bottom sheets under 768px (mục 4, các khổ). */
export const MATRIX_SHEET =
  'max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:max-h-[92dvh] max-md:w-full max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-b-none max-md:pb-[max(1.5rem,env(safe-area-inset-bottom))]';

/** One line of Xem thay đổi: a module of one role, or one role on a module ("Theo module"). */
export interface ReviewItem {
  readonly key: string;
  readonly title: string;
  readonly subtitle: string;
  readonly module: MatrixModule;
}

export function ReviewDialog({
  open,
  onOpenChange,
  items,
  saved,
  draft,
  summary,
  saveLabel,
  saving,
  onRevert,
  onSave,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** The changed lines, in display order. */
  readonly items: readonly ReviewItem[];
  readonly saved: Draft;
  readonly draft: Draft;
  readonly summary: string;
  readonly saveLabel: string;
  readonly saving: boolean;
  readonly onRevert: (key: string) => void;
  readonly onSave: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const actionTitle = (module: MatrixModule, name: string) =>
    module.actions.find((action) => action.name === name)?.title ?? name;
  const scopeText = (scope: DataScope | null) =>
    scope
      ? t(`docs.scopes.${scope.slice(4)}`)
      : t('permissionMatrix.review.none');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn('sm:max-w-2xl', MATRIX_SHEET)}>
        <DialogHeader>
          <DialogTitle>{t('permissionMatrix.review.title')}</DialogTitle>
          <DialogDescription>{summary}</DialogDescription>
        </DialogHeader>
        {items.length ? (
          <ul className='-mx-2 flex max-h-[60dvh] flex-col overflow-y-auto'>
            {items.map(({ key, title, subtitle, module }) => {
              const before = saved[key] ?? EMPTY_ACCESS;
              const after = draft[key] ?? EMPTY_ACCESS;
              const change = changeOf(module, before, after);
              return (
                <li
                  key={key}
                  className='flex items-start gap-3 border-b px-2 py-2.5 last:border-b-0 max-sm:flex-wrap'
                >
                  <LevelSwatch
                    level={levelOf(module, after)}
                    className='mt-1'
                  />
                  <div className='flex w-40 shrink-0 flex-col max-sm:w-auto max-sm:flex-1'>
                    <span className='font-medium'>{title}</span>
                    <span className='text-xs text-muted-foreground'>
                      {subtitle}
                    </span>
                  </div>
                  <div className='flex min-w-0 flex-1 flex-col gap-0.5 text-sm max-sm:order-last max-sm:basis-full max-sm:pl-6'>
                    {change.added.length ? (
                      <span className='text-tone-green-foreground'>
                        {t('permissionMatrix.review.added', {
                          actions: change.added
                            .map((name) => actionTitle(module, name))
                            .join(', '),
                        })}
                      </span>
                    ) : null}
                    {change.removed.length ? (
                      <span className='text-tone-rose-foreground'>
                        {t('permissionMatrix.review.removed', {
                          actions: change.removed
                            .map((name) => actionTitle(module, name))
                            .join(', '),
                        })}
                      </span>
                    ) : null}
                    {change.scope ? (
                      <span>
                        {t('permissionMatrix.review.scope', {
                          from: scopeText(change.scope.from),
                          to: scopeText(change.scope.to),
                        })}
                      </span>
                    ) : null}
                    {change.groups.map((group) => (
                      <span key={group.key}>
                        {t('permissionMatrix.review.group', {
                          group:
                            module.groups.find((item) => item.key === group.key)
                              ?.title ?? group.key,
                          from: t(`docs.groupLevels.${group.from}`),
                          to: t(`docs.groupLevels.${group.to}`),
                        })}
                      </span>
                    ))}
                  </div>
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    className='pointer-coarse:size-10'
                    aria-label={t('permissionMatrix.review.revert', {
                      module: title,
                    })}
                    title={t('permissionMatrix.review.revert', {
                      module: title,
                    })}
                    onClick={() => onRevert(key)}
                  >
                    <Undo2 />
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className='text-sm text-muted-foreground'>
            {t('permissionMatrix.review.nothingLeft')}
          </p>
        )}
        <DialogFooter>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            {t('permissionMatrix.review.keepEditing')}
          </Button>
          <PendingButton
            busy={saving}
            disabled={!items.length}
            onClick={onSave}
          >
            {saveLabel}
          </PendingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function CopyDialog({
  open,
  onOpenChange,
  roles,
  current,
  title,
  onPick,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly roles: readonly RoleSummary[] | undefined;
  readonly current: string;
  readonly title: (role: RoleSummary) => string;
  readonly onPick: (role: RoleSummary) => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState<string>();
  const list = (roles ?? []).filter(
    (role) =>
      role.key !== current &&
      !role.unrestricted &&
      matchesSearch(`${title(role)} ${role.key}`, query),
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn('sm:max-w-md', MATRIX_SHEET)}>
        <DialogHeader>
          <DialogTitle>{t('permissionMatrix.copy.title')}</DialogTitle>
          <DialogDescription>
            {t('permissionMatrix.copy.hint')}
          </DialogDescription>
        </DialogHeader>
        <Input
          type='search'
          value={query}
          placeholder={t('permissionMatrix.copy.search')}
          aria-label={t('permissionMatrix.copy.search')}
          onChange={(event) => setQuery(event.target.value)}
        />
        <ul className='-mx-2 flex max-h-[50dvh] flex-col overflow-y-auto'>
          {roles === undefined ? (
            <li className='px-2 py-2 text-sm text-muted-foreground'>
              {t('permissionMatrix.copy.loading')}
            </li>
          ) : list.length ? (
            list.map((role) => (
              <li key={role.key}>
                <button
                  type='button'
                  disabled={busy !== undefined}
                  onClick={() => {
                    setBusy(role.key);
                    void onPick(role).finally(() => setBusy(undefined));
                  }}
                  className='flex h-10 w-full items-center gap-2 rounded-md px-2 text-left text-sm outline-none hover:bg-(--hover) focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 pointer-coarse:h-11'
                >
                  <IconTile
                    icon={ShieldCheck}
                    tone={roleTone(role)}
                    size={24}
                  />
                  <span className='min-w-0 flex-1 truncate'>{title(role)}</span>
                  {busy === role.key ? (
                    <span className='text-xs text-muted-foreground'>
                      {t('permissionMatrix.copy.loading')}
                    </span>
                  ) : null}
                </button>
              </li>
            ))
          ) : (
            <li className='px-2 py-2 text-sm text-muted-foreground'>
              {t('permissionMatrix.copy.empty')}
            </li>
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}

/** Hàng loạt… (Tổng quan, editing): one shared action on or off for every visible module. */
export function BulkDialog({
  open,
  onOpenChange,
  columns,
  count,
  onApply,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly columns: readonly { key: ColumnKey; group: string }[];
  readonly count: number;
  readonly onApply: (column: ColumnKey, on: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [column, setColumn] = useState<ColumnKey>();
  const [on, setOn] = useState<'on' | 'off'>();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setColumn(undefined);
          setOn(undefined);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className={cn('sm:max-w-lg', MATRIX_SHEET)}>
        <DialogHeader>
          <DialogTitle>{t('permissionMatrix.bulk.title')}</DialogTitle>
          <DialogDescription>
            {t('permissionMatrix.bulk.applyTo', { count })}
          </DialogDescription>
        </DialogHeader>
        <div className='flex flex-col gap-1.5'>
          <span className='text-xs font-medium text-muted-foreground'>
            {t('permissionMatrix.bulk.action')}
          </span>
          <Segmented<ColumnKey>
            label={t('permissionMatrix.bulk.action')}
            value={column}
            options={columns.map((item) => ({
              value: item.key,
              label: t(`permissionMatrix.columns.full.${item.key}`),
            }))}
            onChange={setColumn}
          />
        </div>
        <div className='flex flex-col gap-1.5'>
          <span className='text-xs font-medium text-muted-foreground'>
            {t('permissionMatrix.bulk.what')}
          </span>
          <Segmented<'on' | 'off'>
            label={t('permissionMatrix.bulk.what')}
            value={on}
            options={[
              { value: 'on', label: t('permissionMatrix.bulk.on') },
              { value: 'off', label: t('permissionMatrix.bulk.off') },
            ]}
            onChange={setOn}
          />
        </div>
        <DialogFooter>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            {t('permissionMatrix.cancel')}
          </Button>
          <Button
            disabled={!column || !on}
            onClick={() => {
              if (column && on) onApply(column, on === 'on');
              setColumn(undefined);
              setOn(undefined);
            }}
          >
            {t('permissionMatrix.apply')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export type SectionTarget = 'documents' | 'catalogs' | 'all';

/** "Chọn thao tác và phạm vi…" from a subsystem's ⋯: actions to turn on and a scope, for its documents, catalogs or all. */
export function SectionDialog({
  section,
  onOpenChange,
  onApply,
}: {
  readonly section:
    | {
        readonly key: string;
        readonly title: string;
        readonly modules: readonly MatrixModule[];
      }
    | undefined;
  readonly onOpenChange: (open: boolean) => void;
  readonly onApply: (input: {
    readonly target: SectionTarget;
    readonly actions: readonly ColumnKey[];
    readonly scope?: DataScope;
  }) => void;
}): ReactElement {
  const { t } = useTranslation();
  const modules = section?.modules ?? [];
  const hasDocuments = modules.some((module) => module.kind === 'document');
  const hasCatalogs = modules.some((module) => module.kind === 'catalog');
  const [target, setTarget] = useState<SectionTarget>();
  const [actions, setActions] = useState<readonly ColumnKey[]>([]);
  const [scope, setScope] = useState<DataScope>();
  const effective: SectionTarget =
    target ?? (hasDocuments && hasCatalogs ? 'documents' : 'all');
  const columns = [
    ...new Set(
      modules.flatMap((module) =>
        module.actions.flatMap((action) =>
          action.column ? [action.column] : [],
        ),
      ),
    ),
  ];
  const scoped = modules.some((module) => module.scopes.length);
  const reset = () => {
    setTarget(undefined);
    setActions([]);
    setScope(undefined);
  };
  return (
    <Dialog
      open={section !== undefined}
      onOpenChange={(next) => {
        if (!next) reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className={cn('sm:max-w-lg', MATRIX_SHEET)}>
        <DialogHeader>
          <DialogTitle>
            {t('permissionMatrix.section.title', {
              section: section?.title ?? '',
            })}
          </DialogTitle>
          <DialogDescription>
            {t('permissionMatrix.section.hint')}
          </DialogDescription>
        </DialogHeader>
        {hasDocuments && hasCatalogs ? (
          <div className='flex flex-col gap-1.5'>
            <span className='text-xs font-medium text-muted-foreground'>
              {t('permissionMatrix.section.applyTo')}
            </span>
            <Segmented<SectionTarget>
              label={t('permissionMatrix.section.applyTo')}
              value={effective}
              options={[
                {
                  value: 'documents',
                  label: t('permissionMatrix.grid.allDocuments'),
                },
                {
                  value: 'catalogs',
                  label: t('permissionMatrix.grid.allCatalogs'),
                },
                { value: 'all', label: t('permissionMatrix.section.all') },
              ]}
              onChange={setTarget}
            />
          </div>
        ) : null}
        <div className='flex flex-col gap-1.5'>
          <span className='text-xs font-medium text-muted-foreground'>
            {t('permissionMatrix.section.actions')}
          </span>
          <div className='flex flex-wrap gap-1.5'>
            {columns.map((column) => (
              <ActionToggle
                key={column}
                label={t(`permissionMatrix.columns.full.${column}`)}
                on={actions.includes(column)}
                risk={['delete', 'cancel', 'export', 'import'].includes(column)}
                disabled={false}
                onToggle={() =>
                  setActions((old) =>
                    old.includes(column)
                      ? old.filter((item) => item !== column)
                      : [...old, column],
                  )
                }
              />
            ))}
          </div>
        </div>
        {scoped ? (
          <div className='flex flex-col gap-1.5'>
            <span className='text-xs font-medium text-muted-foreground'>
              {t('permissionMatrix.columns.scope')}
            </span>
            <Segmented<DataScope>
              label={t('permissionMatrix.columns.scope')}
              value={scope}
              options={(['erp.all', 'erp.unit', 'erp.personal'] as const).map(
                (value) => ({
                  value,
                  label: t(`docs.scopes.${value.slice(4)}`),
                }),
              )}
              onChange={setScope}
            />
            <span className='text-xs text-muted-foreground'>
              {t('permissionMatrix.section.catalogScope')}
            </span>
          </div>
        ) : null}
        <DialogFooter>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            {t('permissionMatrix.cancel')}
          </Button>
          <Button
            disabled={!actions.length && !scope}
            onClick={() => {
              onApply({ target: effective, actions, scope });
              reset();
            }}
          >
            {t('permissionMatrix.apply')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
