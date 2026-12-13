import { useAppLocale } from '@nocobase/app-plugin-i18n/client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  Languages,
  LayoutList,
  Moon,
  Palette,
  Sun,
  SunMoon,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useId, useState, type ReactElement, type ReactNode } from 'react';

import { IconTile } from '#components/icon-tile';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Button } from '#components/ui/button';
import type { Tone } from '#components/tone';
import { cn } from 'cn';

import { useLocaleChange } from '../../layouts/components/use-locale-change.js';
import { useThemePreset } from '../../theme/theme-context.js';
import { themePresets } from '../../theme/theme-presets.js';
import { ScopeChip, SectionTitle, TitleWithScope } from './parts.js';
import { useFigure } from './use-figure.js';

const COLOR_MODES = ['light', 'dark', 'system'] as const;

/**
 * Preferences (docs/design/vong-2-ca-nhan.md): the same language, color mode and density as the account menu's shortcuts,
 * so a change in one shows in the other. Each choice is a tile that shows what it looks like (Dribbble "Appearance
 * settings" by Untitled UI: pictures to pick from, not a list of words). They belong to this browser and person.
 */
export default function AppearancePage(): ReactElement {
  const { t } = useTranslation();
  const { locale, locales, switching } = useAppLocale();
  const handleLocaleChange = useLocaleChange();
  const { theme, setTheme } = useTheme();
  const { preset, setPreset } = useThemePreset();

  return (
    <PageContainer className='max-w-4xl'>
      <PageHeader
        title={
          <TitleWithScope
            title={t('personal.me.appearance.title')}
            scope={<ScopeChip rule={t('personal.me.appearance.scopeRule')} />}
          />
        }
        description={t('personal.me.appearance.lead')}
      />
      <div className='flex flex-col gap-5'>
        <LivePreview dense={preset === 'compact'} />
        <Choices
          icon={SunMoon}
          tone='violet'
          legend={t('appearance.mode', { defaultValue: 'Color mode' })}
          value={theme ?? 'system'}
          onChange={setTheme}
          options={COLOR_MODES.map((mode) => ({
            value: mode,
            label: t('appearance.' + mode, {
              defaultValue: mode[0].toUpperCase() + mode.slice(1),
            }),
            preview: <ModePreview mode={mode} />,
          }))}
        />
        <Choices
          icon={LayoutList}
          tone='teal'
          legend={t('appearance.preset', { defaultValue: 'Theme' })}
          value={preset}
          onChange={(value) => {
            const selected = themePresets.find((item) => item.id === value);
            if (selected) setPreset(selected.id);
          }}
          options={themePresets.map((item) => ({
            value: item.id,
            label: t(item.labelKey, {
              defaultValue: item.id.charAt(0).toUpperCase() + item.id.slice(1),
            }),
            preview: <DensityPreview dense={item.id === 'compact'} />,
          }))}
        />
        {locales.length > 1 ? (
          <Choices
            icon={Languages}
            tone='blue'
            legend={t('actions.language', { defaultValue: 'Language' })}
            value={locale}
            disabled={switching}
            onChange={handleLocaleChange}
            options={locales.map((definition) => ({
              value: definition.locale,
              label: definition.label,
              preview: (
                <span className='grid h-14 place-items-center text-2xl font-semibold text-tone-blue-foreground'>
                  {codeOf(definition.locale)}
                </span>
              ),
            }))}
          />
        ) : null}
        <SavedTables />
      </div>
    </PageContainer>
  );
}

/** How many rows of a list a screen shows in each density, from this window's size (the preview's one sentence). */
function rowsFor(height: number, rowHeight: number): number {
  return Math.max(1, Math.floor((height - 260) / rowHeight));
}

/**
 * A small payment-voucher table in the density that is chosen now, with one sentence about this window: how many rows
 * each density shows. The choice above changes the table at once, so the person sees the result before leaving.
 */
function LivePreview({ dense }: { readonly dense: boolean }): ReactElement {
  const { t } = useTranslation();
  const [size] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  const rows = [
    ['PC-0412', 'Công ty Hoàng Long', '12.400.000'],
    ['PC-0411', 'Cửa hàng Minh Anh', '3.250.000'],
    ['PC-0410', 'Điện lực Hà Nội', '8.900.000'],
    ['PC-0409', 'Vận tải Bắc Nam', '5.600.000'],
  ];
  return (
    <section
      aria-label={t('personal.me.appearance.preview')}
      className='bg-card flex flex-col gap-3 rounded-lg border p-4'
    >
      <SectionTitle>{t('personal.me.appearance.preview')}</SectionTitle>
      <table
        data-testid='appearance-preview'
        className='text-14 w-full border-collapse'
      >
        <tbody>
          {rows.map((row) => (
            <tr
              key={row[0]}
              className={cn('border-b last:border-b-0', dense ? 'h-8' : 'h-11')}
            >
              {row.map((cell, index) => (
                <td
                  key={cell}
                  className={cn(
                    'border-r px-2 last:border-r-0',
                    index === 2 && 'text-right tabular-nums',
                  )}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className='text-12 text-muted-foreground'>
        {t('personal.me.appearance.density', {
          width: size.width,
          compact: rowsFor(size.height, 32),
          comfortable: rowsFor(size.height, 44),
        })}
      </p>
    </section>
  );
}

interface SavedTable {
  readonly tableId: string;
  readonly updatedAt: string;
}

/** The tables whose columns this person changed (M12), each with a reset. Hidden when there is none. */
function SavedTables(): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const saved = useFigure<SavedTable[]>('me/tableSettings');
  const [busy, setBusy] = useState<string>();
  if (!saved.data || saved.data.length === 0) return null;
  const reset = async (tableId: string): Promise<void> => {
    setBusy(tableId);
    try {
      await api.request({
        path: `me/tableSettings/${encodeURIComponent(tableId)}`,
        method: 'DELETE',
      });
      toaster.show({
        type: 'success',
        title: t('personal.me.appearance.resetDone'),
      });
      saved.reload();
    } catch {
      toaster.show({ type: 'error', title: t('personal.security.failed') });
    } finally {
      setBusy(undefined);
    }
  };
  return (
    <section className='bg-card flex flex-col gap-2 rounded-lg border p-4'>
      <SectionTitle>
        {t('personal.me.appearance.tables', { count: saved.data.length })}
      </SectionTitle>
      <ul className='divide-y'>
        {saved.data.map((item) => (
          <li
            key={item.tableId}
            className='flex min-h-11 items-center justify-between gap-3'
          >
            <span className='text-14 min-w-0 break-words'>{item.tableId}</span>
            <Button
              variant='outline'
              size='sm'
              className='pointer-coarse:min-h-11'
              disabled={busy === item.tableId}
              onClick={() => void reset(item.tableId)}
            >
              {t('personal.me.appearance.reset')}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

const codeOf = (locale: string): string =>
  locale.startsWith('zh') ? '中' : locale.slice(0, 2).toUpperCase();

/**
 * The mode as a picture: sun on a warm field, moon on a dusk field, both halves for "system". The page's own tokens
 * cannot be shown in the other mode (the theme switches on the document, not on a block), so the tiles say it with
 * the tone colours that stay the same in both modes.
 */
function ModePreview({ mode }: { readonly mode: 'light' | 'dark' | 'system' }) {
  const sun = (
    <span className='grid h-14 flex-1 place-items-center bg-tone-amber-surface text-tone-amber-foreground'>
      <Sun aria-hidden className='size-6' />
    </span>
  );
  const moon = (
    <span className='grid h-14 flex-1 place-items-center bg-tone-violet-surface text-tone-violet-foreground'>
      <Moon aria-hidden className='size-6' />
    </span>
  );
  return (
    <div className='flex'>
      {mode !== 'dark' ? sun : null}
      {mode !== 'light' ? moon : null}
    </div>
  );
}

/** Rows of a list, tight or loose, so the density can be seen before it is chosen. */
function DensityPreview({ dense }: { readonly dense: boolean }) {
  return (
    <div
      className={cn('flex h-14 flex-col p-1.5', dense ? 'gap-0.5' : 'gap-1.5')}
    >
      {Array.from({ length: dense ? 6 : 4 }, (_, index) => (
        <span key={index} className='h-1.5 rounded-sm bg-muted-foreground/30' />
      ))}
    </div>
  );
}

interface Option {
  readonly value: string;
  readonly label: ReactNode;
  readonly preview: ReactNode;
  readonly icon?: typeof Sun;
}

interface ChoicesProps {
  readonly icon: typeof Palette;
  readonly tone: Tone;
  readonly legend: ReactNode;
  readonly value: string;
  readonly disabled?: boolean;
  readonly onChange: (value: string) => void;
  readonly options: readonly Option[];
}

/** One group of picture tiles: a native radio inside each tile, so the keyboard and the screen reader get it free. */
function Choices({
  icon,
  tone,
  legend,
  value,
  disabled,
  onChange,
  options,
}: ChoicesProps): ReactElement {
  const groupId = useId();
  return (
    <fieldset
      disabled={disabled}
      className='rounded-lg border bg-card p-4 disabled:opacity-60'
    >
      <legend className='sr-only'>{legend}</legend>
      <div className='mb-3 flex items-center gap-2.5 text-sm font-semibold'>
        <IconTile icon={icon} tone={tone} size={32} />
        {legend}
      </div>
      <div className='grid grid-cols-3 gap-3 max-sm:gap-2'>
        {options.map((option) => {
          const Icon = option.icon;
          const selected = option.value === value;
          return (
            <label
              key={option.value}
              className={cn(
                'relative flex min-h-11 cursor-pointer flex-col overflow-hidden rounded-md border bg-background transition-colors hover:bg-hover/60',
                'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                selected && 'border-primary ring-1 ring-primary',
              )}
            >
              <input
                type='radio'
                name={groupId}
                value={option.value}
                checked={selected}
                onChange={() => onChange(option.value)}
                className='sr-only'
              />
              <div className='border-b bg-muted/40'>{option.preview}</div>
              <span className='flex items-center gap-1.5 px-2.5 py-2 text-sm font-medium'>
                {Icon ? (
                  <Icon
                    aria-hidden
                    className={cn(
                      'size-4',
                      selected ? 'text-primary' : 'text-muted-foreground',
                    )}
                  />
                ) : null}
                {option.label}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
