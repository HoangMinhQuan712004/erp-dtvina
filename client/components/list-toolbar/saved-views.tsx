import { useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { BookmarkIcon, CheckIcon, EllipsisIcon } from 'lucide-react';
import { useState, type FormEvent, type ReactElement } from 'react';
import { cn } from 'cn';

import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Input } from '#components/ui/input';

import {
  MAX_SAVED_VIEWS,
  MAX_VIEW_NAME,
  type DataTableSavedViews,
  type SavedView,
} from './model.js';
import { ToolbarOverlay } from './overlay.js';

/** What `DataTable` keeps with a person's column settings of the table and hands to the saved-filter controls. */
export interface SavedViewsStore {
  readonly views: readonly SavedView[];
  /** Adds a view of the current query; false when the list is full. */
  readonly add: (name: string, query: string) => boolean;
  readonly rename: (id: string, name: string) => void;
  readonly remove: (id: string) => void;
}

/** The box that names a filter to save (and renames one): one field, `Enter` saves, `Esc` closes, nobody else sees it. */
export function SaveViewForm({
  initial = '',
  title,
  onSubmit,
  onCancel,
}: {
  readonly initial?: string;
  readonly title?: string;
  readonly onSubmit: (name: string) => void;
  readonly onCancel: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [name, setName] = useState(initial);
  const trimmed = name.trim();
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (trimmed) onSubmit(trimmed);
  };
  return (
    <form
      data-slot='save-view-form'
      className='flex flex-col gap-3 p-3'
      onSubmit={submit}
    >
      {title ? <p className='text-sm font-medium'>{title}</p> : null}
      <label className='flex flex-col gap-1.5 text-sm'>
        <span className='text-muted-foreground'>
          {t('listToolbar.saved.nameLabel')}
        </span>
        <Input
          autoFocus
          value={name}
          maxLength={MAX_VIEW_NAME}
          placeholder={t('listToolbar.saved.namePlaceholder')}
          aria-label={t('listToolbar.saved.nameLabel')}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <p className='text-xs text-muted-foreground'>
        {t('listToolbar.saved.onlyYou')}
      </p>
      <div className='flex justify-end gap-2'>
        <Button
          type='button'
          variant='ghost'
          className='pointer-coarse:min-h-11'
          onClick={onCancel}
        >
          {t('listToolbar.saved.cancel')}
        </Button>
        <Button
          type='submit'
          disabled={!trimmed}
          className='pointer-coarse:min-h-11'
        >
          {t('listToolbar.saved.save')}
        </Button>
      </div>
    </form>
  );
}

/**
 * "Lưu bộ lọc" of the applied row: a small box under the button that names the filter now applied. Saved views are
 * the person's own, kept with the table's column settings.
 */
export function SaveViewButton({
  store,
  query,
}: {
  readonly store: SavedViewsStore;
  readonly query: string;
}): ReactElement {
  const { t } = useTranslation();
  const toaster = useToaster();
  const [open, setOpen] = useState(false);
  return (
    <ToolbarOverlay
      open={open}
      onOpenChange={setOpen}
      title={t('listToolbar.applied.save')}
      trigger={
        <Button
          type='button'
          variant='ghost'
          size='sm'
          data-slot='save-view'
          className='pointer-coarse:min-h-11'
        >
          <BookmarkIcon aria-hidden />
          {t('listToolbar.applied.save')}
        </Button>
      }
    >
      <SaveViewForm
        onCancel={() => setOpen(false)}
        onSubmit={(name) => {
          if (store.add(name, query)) {
            setOpen(false);
            toaster.show({
              type: 'success',
              title: t('listToolbar.saved.saved'),
            });
          } else {
            toaster.show({
              type: 'error',
              title: t('listToolbar.saved.full'),
            });
          }
        }}
      />
    </ToolbarOverlay>
  );
}

/**
 * "Bộ lọc đã lưu": the person's own saved filters, one click to apply. The view that matches the URL has the tick; a
 * saved filter is only a name for a query, so changing one condition ends the match (no hidden "editing view X").
 */
export function SavedViewsMenu({
  store,
  current,
  controlled,
}: {
  readonly store: SavedViewsStore;
  readonly current: DataTableSavedViews;
  /** Opened and closed from outside (the "⋯" menu of a narrow toolbar); the menu then draws no button. */
  readonly controlled?: {
    readonly open: boolean;
    readonly onOpenChange: (open: boolean) => void;
  };
}): ReactElement {
  const { t } = useTranslation();
  const toaster = useToaster();
  const [ownOpen, setOwnOpen] = useState(false);
  const open = controlled ? controlled.open : ownOpen;
  const setOpen = controlled ? controlled.onOpenChange : setOwnOpen;
  const [mode, setMode] = useState<
    { kind: 'list' } | { kind: 'save' } | { kind: 'rename'; view: SavedView }
  >({ kind: 'list' });
  const matched = store.views.find((view) => view.query === current.query);
  const atDefault = current.query === '';
  const close = () => {
    setOpen(false);
    setMode({ kind: 'list' });
  };
  const row =
    'flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-12';
  return (
    <ToolbarOverlay
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setMode({ kind: 'list' });
      }}
      title={t('listToolbar.saved.title')}
      width='w-[min(18rem,calc(100vw-1rem))]'
      trigger={
        controlled ? (
          // Opened from the "⋯" menu of a narrow toolbar, which has no room for a button of its own.
          <span hidden aria-hidden />
        ) : (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            data-slot='saved-views'
            aria-label={t('listToolbar.saved.button')}
            title={t('listToolbar.saved.button')}
            className='pointer-coarse:min-h-11 pointer-coarse:min-w-11 max-lg:px-2'
          >
            <BookmarkIcon aria-hidden />
            <span className='max-lg:sr-only'>
              {t('listToolbar.saved.button')}
            </span>
          </Button>
        )
      }
    >
      {mode.kind === 'save' ? (
        <SaveViewForm
          onCancel={close}
          onSubmit={(name) => {
            if (store.add(name, current.query)) {
              close();
              toaster.show({
                type: 'success',
                title: t('listToolbar.saved.saved'),
              });
            } else
              toaster.show({
                type: 'error',
                title: t('listToolbar.saved.full'),
              });
          }}
        />
      ) : mode.kind === 'rename' ? (
        <SaveViewForm
          initial={mode.view.name}
          title={t('listToolbar.saved.renameTitle')}
          onCancel={() => setMode({ kind: 'list' })}
          onSubmit={(name) => {
            store.rename(mode.view.id, name);
            setMode({ kind: 'list' });
            toaster.show({
              type: 'success',
              title: t('listToolbar.saved.renamed'),
            });
          }}
        />
      ) : (
        <div role='menu' className='flex flex-col gap-0.5 p-1'>
          <button
            type='button'
            role='menuitem'
            data-slot='saved-view-default'
            className={row}
            onClick={() => {
              current.reset();
              close();
            }}
          >
            <span className='flex-1'>{t('listToolbar.saved.none')}</span>
            {atDefault ? (
              <CheckIcon
                aria-label={t('listToolbar.saved.current')}
                className='size-4'
              />
            ) : null}
          </button>
          {store.views.map((view) => (
            <div
              key={view.id}
              data-slot='saved-view'
              data-current={view.id === matched?.id ? '' : undefined}
              className='flex items-center gap-0.5'
            >
              <button
                type='button'
                role='menuitem'
                aria-label={t('listToolbar.saved.apply', { name: view.name })}
                className={cn(row, 'min-w-0 flex-1')}
                onClick={() => {
                  current.apply(view.query);
                  close();
                }}
              >
                <span className='min-w-0 flex-1 truncate'>{view.name}</span>
                {view.id === matched?.id ? (
                  <CheckIcon
                    aria-label={t('listToolbar.saved.current')}
                    className='size-4 shrink-0'
                  />
                ) : null}
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger
                  render={
                    <Button
                      type='button'
                      variant='ghost'
                      size='icon-sm'
                      aria-label={t('listToolbar.saved.more', {
                        name: view.name,
                      })}
                      className='shrink-0 pointer-coarse:size-11'
                    />
                  }
                >
                  <EllipsisIcon aria-hidden />
                </DropdownMenuTrigger>
                <DropdownMenuContent align='end'>
                  <DropdownMenuItem
                    onClick={() => setMode({ kind: 'rename', view })}
                  >
                    {t('listToolbar.saved.rename')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant='destructive'
                    onClick={() => {
                      store.remove(view.id);
                      toaster.show({
                        type: 'success',
                        title: t('listToolbar.saved.deleted'),
                      });
                    }}
                  >
                    {t('listToolbar.saved.delete')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          ))}
          <div className='mt-1 border-t border-border pt-1'>
            <button
              type='button'
              role='menuitem'
              className={cn(row, 'text-primary')}
              disabled={atDefault || store.views.length >= MAX_SAVED_VIEWS}
              onClick={() => setMode({ kind: 'save' })}
            >
              {t('listToolbar.saved.saveCurrent')}
            </button>
          </div>
        </div>
      )}
    </ToolbarOverlay>
  );
}
