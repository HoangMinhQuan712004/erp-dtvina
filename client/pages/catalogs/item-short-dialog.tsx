import { useTranslation } from '@nocobase/i18n/client';
import { cn } from 'cn';
import { ChevronDown } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';

import type { DocumentTypeDescription } from '#components/document-list';
import { TileLead, useOverlayClose } from '#components/overlay';
import { RouteDialog } from '#components/route-dialog';
import { Button } from '#components/ui/button';
import { DialogTitle } from '#components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';
import { Kbd } from '#components/ui/kbd';

import type { CatalogConfig } from './config.js';
import { formFields, type CatalogDraft } from './form-model.js';
import { ItemKindPicker } from './item-short.js';
import type { catalogModule } from './modules.js';

/** The frame of the short "Thêm mặt hàng": goods or service in the head, "Lưu và thêm tiếp" behind the main button's arrow. */
export function ItemShortDialog({
  config,
  tone,
  description,
  draft,
  onChange,
  dirty,
  busy,
  changed,
  errorCount,
  onNextError,
  onUndo,
  keptNote,
  onSubmit,
  picker,
  foot,
  className = 'sm:max-w-[min(74rem,calc(100vw-3rem))]',
  children,
}: {
  readonly config: CatalogConfig;
  readonly tone: ReturnType<typeof catalogModule>['tone'];
  readonly description: DocumentTypeDescription | undefined;
  readonly draft: CatalogDraft | undefined;
  readonly onChange: (draft: CatalogDraft) => void;
  readonly dirty: () => boolean;
  readonly busy: boolean;
  readonly changed: readonly string[];
  readonly errorCount: number;
  readonly onNextError: () => void;
  readonly onUndo: () => void;
  readonly keptNote: string;
  readonly onSubmit: (again: boolean) => void;
  /** Another catalog's choice in the head, in place of "goods or service". */
  readonly picker?: ReactNode;
  /** A foot whose "and the next one" sits behind the main button's arrow, and counts what changed. */
  readonly foot?: SplitFoot;
  /** The dialog's width, where a catalog's mock is narrower than the item's. */
  readonly className?: string;
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const kind = description
    ? formFields(description).find((field) => field.name === 'itemType')
    : undefined;
  return (
    <RouteDialog
      title={t(`catalogs.${config.key}.newTitle`)}
      dirty={dirty}
      className={className}
      header={
        <ShortHead config={config} tone={tone}>
          {picker ??
            (kind && draft && draft.values.isFixedAsset !== 'true' ? (
              <ItemKindPicker
                field={kind}
                value={draft.values.itemType ?? ''}
                onChange={(itemType) =>
                  onChange({ ...draft, values: { ...draft.values, itemType } })
                }
              />
            ) : null)}
        </ShortHead>
      }
      footer={
        <Footer
          busy={busy || !description}
          changed={changed}
          errorCount={errorCount}
          onNextError={onNextError}
          onUndo={onUndo}
          keptNote={keptNote}
          primary={t(`catalogs.${config.key}.new`)}
          onSubmit={onSubmit}
          split={foot}
        />
      }
    >
      <div className='-mx-4 -my-5 sm:-mx-(--overlay-pad)'>{children}</div>
    </RouteDialog>
  );
}

/** What the short customer form says of its own in the foot (mau-khach-hang). */
export interface SplitFoot {
  /** Said under "Lưu và thêm tiếp" in the arrow's menu: what the next one keeps. */
  readonly note: string;
  /** "Đã sửa N ô", in place of the changed fields and their undo. */
  readonly changedText: string;
}

export function ShortHead({
  config,
  tone,
  children,
}: {
  readonly config: CatalogConfig;
  readonly tone: ReturnType<typeof catalogModule>['tone'];
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <header
      data-slot='item-short-head'
      className='flex shrink-0 flex-wrap items-center gap-3 border-b py-3 pr-14 pl-4 max-sm:pt-6 sm:pl-6'
    >
      <TileLead icon={config.icon} tone={tone} />
      <DialogTitle className='min-w-0 flex-1 text-16! font-semibold'>
        {t(`catalogs.${config.key}.new`)}
      </DialogTitle>
      {children}
    </header>
  );
}

export function Footer({
  busy,
  changed,
  errorCount,
  onNextError,
  onUndo,
  keptNote,
  primary,
  onSubmit,
  again = true,
  split,
}: {
  readonly busy: boolean;
  readonly changed: readonly string[];
  readonly errorCount: number;
  readonly onNextError: () => void;
  readonly onUndo: () => void;
  readonly keptNote: string;
  readonly primary: string;
  readonly onSubmit: (again: boolean) => void;
  /** `false`: a record added from a picker is chosen at once, so there is no "and the next one". */
  readonly again?: boolean;
  readonly split?: SplitFoot;
}): ReactElement {
  const { t } = useTranslation();
  const { requestClose } = useOverlayClose();
  return (
    <div
      data-slot='item-short-foot'
      className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t bg-popover px-4 py-3 max-sm:pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6'
    >
      <div
        aria-live='polite'
        className='flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-13 text-muted-foreground'
      >
        {errorCount ? (
          <button
            type='button'
            className='font-medium text-destructive underline-offset-2 hover:underline pointer-coarse:min-h-11'
            onClick={onNextError}
          >
            {t('overlay.errors', { count: errorCount })}
          </button>
        ) : null}
        {changed.length && split ? <span>{split.changedText}</span> : null}
        {changed.length && !split ? (
          <span className='inline-flex items-center gap-2'>
            <span>
              {changed.length <= 2
                ? t('overlay.changed', { fields: changed.join(', ') })
                : t('overlay.changedMany', { count: changed.length })}
            </span>
            <button
              type='button'
              className='text-primary underline-offset-4 hover:underline pointer-coarse:min-h-11'
              onClick={onUndo}
            >
              {t('overlay.undo')}
            </button>
          </span>
        ) : null}
        <span>{keptNote}</span>
      </div>
      <div className='ml-auto flex flex-wrap items-center justify-end gap-2 max-sm:w-full max-sm:*:flex-1'>
        <Button
          type='button'
          variant='ghost'
          className='pointer-coarse:h-11'
          onClick={requestClose}
        >
          {t('settings.cancel')}
          <Kbd className='max-sm:hidden pointer-coarse:hidden'>Esc</Kbd>
        </Button>
        <div className='flex'>
          <Button
            type='button'
            disabled={busy}
            className={cn(
              'flex-1 pointer-coarse:h-11',
              again && 'rounded-r-none',
            )}
            onClick={() => onSubmit(false)}
          >
            {primary}
            <Kbd className='bg-primary-foreground/20 text-primary-foreground max-sm:hidden pointer-coarse:hidden'>
              Ctrl ↵
            </Kbd>
          </Button>
          {again ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button
                    type='button'
                    disabled={busy}
                    aria-label={t('shortForms.item.saveAndNext')}
                    className='rounded-l-none border-l border-primary-foreground/30 px-2.5 pointer-coarse:size-11'
                  />
                }
              >
                <ChevronDown />
              </DropdownMenuTrigger>
              <DropdownMenuContent align='end' side='top' className='w-72'>
                <DropdownMenuItem
                  className='grid gap-0.5 pointer-coarse:min-h-11'
                  onClick={() => onSubmit(true)}
                >
                  <span className='font-medium'>
                    {t('shortForms.item.saveAndNext')}
                  </span>
                  {(split?.note ?? keptNote) ? (
                    <span className='text-13 text-muted-foreground'>
                      {split?.note ?? keptNote}
                    </span>
                  ) : null}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </div>
    </div>
  );
}
