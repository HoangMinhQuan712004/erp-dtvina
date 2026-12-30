import { useAppLocale } from '@nocobase/app-plugin-i18n/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Check } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useId, type ReactElement, type ReactNode } from 'react';
import { cn } from 'cn';

import { useLocaleChange } from '../../layouts/components/use-locale-change.js';
import { LIGHT_ONLY } from '../../project/dtvina/light-only.js';
import { useThemePreset } from '../../theme/theme-context.js';
import { themePresets } from '../../theme/theme-presets.js';
import { ModePicture, RowsPicture } from './appearance-parts/pictures.js';
import {
  SavedTables,
  type SavedTable,
} from './appearance-parts/saved-tables.js';
import { useFigure } from './use-figure.js';

const COLOR_MODES = ['light', 'dark', 'system'] as const;

/**
 * Personal settings › Giao diện và ngôn ngữ (mock `storage/ui-workflow/qt-bo-o/mau-ca-nhan/cn-1`, approved
 * 25/12/2026): colour mode and row height as pictures, the language, and the tables whose columns the person changed.
 * A choice applies at once; there is nothing to save.
 */
export default function AppearancePage(): ReactElement {
  const { t } = useTranslation();
  const { locale, locales, switching } = useAppLocale();
  const handleLocaleChange = useLocaleChange();
  const { theme, setTheme } = useTheme();
  const { preset, setPreset } = useThemePreset();
  const saved = useFigure<SavedTable[]>('me/tableSettings');
  // A row can outlive its changes (a column dragged and dragged back): it says nothing, so it is not listed.
  const tables = (saved.data ?? []).filter(
    (item) =>
      item.kind === 'table' &&
      (item.hidden || item.pinned || item.widths || item.views || item.ordered),
  );
  const mode = theme ?? 'system';

  return (
    <div className='@container w-full p-3.5 @[640px]:px-[29px] @[640px]:py-[22px]'>
      <h1 className='sr-only'>{t('personal.me.appearance.title')}</h1>
      <div
        className={cn(
          'grid items-start gap-6',
          tables.length && '@[960px]:grid-cols-[minmax(0,1fr)_430px]',
        )}
      >
        <div className='flex min-w-0 flex-col gap-[18px]'>
          {/* Project edition: dtvina. No colour mode to choose; not indented, so a merge stays clean. */}
          {LIGHT_ONLY ? null : (
          <Group
            title={t('personal.me.appearance.background')}
            hint={t('personal.me.appearance.thisDevice')}
            className='grid-cols-1 @[560px]:grid-cols-3'
          >
            {(name) =>
              COLOR_MODES.map((item) => (
                <Choice
                  key={item}
                  group={name}
                  checked={mode === item}
                  onChoose={() => setTheme(item)}
                  picture={<ModePicture mode={item} />}
                  title={
                    item === 'system'
                      ? t('personal.me.appearance.systemShort')
                      : t(`appearance.${item}`)
                  }
                />
              ))
            }
          </Group>
          )}
          <Group
            title={t('personal.me.appearance.rows')}
            hint={t('personal.me.appearance.thisDevice')}
            className='grid-cols-1 @[560px]:grid-cols-2'
          >
            {(name) =>
              themePresets.map((item) => {
                const dense = item.id === 'compact';
                return (
                  <Choice
                    key={item.id}
                    group={name}
                    checked={preset === item.id}
                    onChoose={() => setPreset(item.id)}
                    picture={<RowsPicture dense={dense} />}
                    title={t(item.labelKey, { defaultValue: item.id })}
                    sub={t('personal.me.appearance.perScreen', {
                      n: rowsFor(window.innerHeight, dense ? 32 : 44),
                    })}
                  />
                );
              })
            }
          </Group>
          {locales.length > 1 ? (
            <Group
              title={t('personal.me.appearance.language')}
              hint={t('personal.me.appearance.byAccount')}
              className='grid-cols-1 @[560px]:grid-cols-3'
            >
              {(name) =>
                // Vietnamese first, the others as the application lists them.
                [...locales]
                  .sort(
                    (a, b) =>
                      Number(b.locale.startsWith('vi')) -
                      Number(a.locale.startsWith('vi')),
                  )
                  .map((definition) => (
                    <label
                      key={definition.locale}
                      className={cn(
                        'bg-card flex h-[46px] cursor-pointer items-center gap-2.5 rounded-[11px] border px-3.5',
                        'has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-2',
                        locale === definition.locale &&
                          'border-primary ring-primary ring-1',
                      )}
                    >
                      <input
                        type='radio'
                        name={name}
                        value={definition.locale}
                        checked={locale === definition.locale}
                        disabled={switching}
                        onChange={() => handleLocaleChange(definition.locale)}
                        className='border-border checked:border-primary size-[17px] shrink-0 appearance-none rounded-full border-[1.5px] checked:border-[5px]'
                      />
                      <b className='text-14 font-semibold'>
                        {definition.label}
                      </b>
                    </label>
                  ))
              }
            </Group>
          ) : null}
        </div>
        {tables.length ? (
          <SavedTables tables={tables} onChanged={saved.reload} />
        ) : null}
      </div>
    </div>
  );
}

/** How many rows of a list this window shows at a row height. */
function rowsFor(height: number, rowHeight: number): number {
  return Math.max(1, Math.floor((height - 260) / rowHeight));
}

/** A titled set of radios; the children draw them under one group name. */
function Group({
  title,
  hint,
  className,
  children,
}: {
  readonly title: string;
  readonly hint: string;
  readonly className: string;
  readonly children: (name: string) => ReactNode;
}): ReactElement {
  const name = useId();
  return (
    <fieldset>
      <legend className='mb-2 flex flex-wrap items-baseline gap-x-2.5'>
        <span className='text-16 font-semibold tracking-tight @[640px]:text-[14.5px]'>
          {title}
        </span>
        <span className='text-muted-foreground text-[12.5px]'>{hint}</span>
      </legend>
      <div className={cn('grid gap-3', className)}>{children(name)}</div>
    </fieldset>
  );
}

/** One picture to choose, with a native radio inside so the keyboard and screen reader work. */
function Choice({
  group,
  checked,
  onChoose,
  picture,
  title,
  sub,
}: {
  readonly group: string;
  readonly checked: boolean;
  readonly onChoose: () => void;
  readonly picture: ReactNode;
  readonly title: string;
  readonly sub?: string;
}): ReactElement {
  return (
    <label
      className={cn(
        'bg-card relative block cursor-pointer overflow-hidden rounded-[14px] border',
        'has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-2',
        checked && 'border-primary ring-primary ring-1',
      )}
    >
      <input
        type='radio'
        name={group}
        checked={checked}
        onChange={onChoose}
        className='sr-only'
      />
      {picture}
      <span className='flex flex-wrap items-baseline gap-x-2.5 border-t py-[9px] pr-9 pl-[13px]'>
        <b className='text-14 font-semibold'>{title}</b>
        {sub ? (
          <small className='text-muted-foreground text-[12.5px]'>{sub}</small>
        ) : null}
      </span>
      {checked ? (
        <span
          aria-hidden
          className='bg-primary text-primary-foreground absolute right-[11px] bottom-[9px] flex size-[19px] items-center justify-center rounded-full'
        >
          <Check className='size-3' strokeWidth={3.5} />
        </span>
      ) : null}
    </label>
  );
}
