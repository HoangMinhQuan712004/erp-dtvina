import { useAppLocale } from '@nocobase/app-plugin-i18n/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useApiClient, useToaster } from '@nocobase/app-client';
import { useId, useState, type ReactElement, type ReactNode } from 'react';

import { SegmentedButtons } from '#components/segmented-buttons';
import { PageContainer } from '#components/page-container';
import { PageHeader } from '#components/page-header';
import { Button } from '#components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from '#components/ui/sheet';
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

  const { resolvedTheme } = useTheme();
  const mode = theme ?? 'system';
  const dark = (mode === 'system' ? resolvedTheme : mode) === 'dark';
  const modeLabel = t('appearance.' + mode, { defaultValue: mode });
  const presetLabel = t(
    themePresets.find((item) => item.id === preset)?.labelKey ?? '',
    { defaultValue: preset },
  );
  return (
    <PageContainer>
      <PageHeader
        title={
          <TitleWithScope
            title={t('personal.me.appearance.title')}
            scope={<ScopeChip rule={t('personal.me.appearance.scopeRule')} />}
          />
        }
        description={t('personal.me.appearance.lead')}
      />
      {/* The drawing (ca-nhan-v4, 06-giao-dien): the choices in one list on the left, what they do on the right. */}
      <div className='grid items-start gap-4 lg:grid-cols-[minmax(0,34rem)_minmax(0,1fr)]'>
        <div className='flex flex-col divide-y rounded-xl border bg-card'>
          <Choices
            legend={t('appearance.mode', { defaultValue: 'Color mode' })}
            value={mode}
            onChange={setTheme}
            options={COLOR_MODES.map((item) => ({
              value: item,
              label:
                item === 'system'
                  ? t('personal.me.appearance.systemShort')
                  : t('appearance.' + item, {
                      defaultValue: item[0].toUpperCase() + item.slice(1),
                    }),
              preview: <ModePreview mode={item} />,
            }))}
          />
          <Setting
            title={t('personal.me.appearance.densityTitle')}
            hint={t('personal.me.appearance.density', {
              width: window.innerWidth,
              compact: rowsFor(window.innerHeight, 32),
              comfortable: rowsFor(window.innerHeight, 44),
            })}
          >
            <SegmentedButtons
              ariaLabel={t('personal.me.appearance.densityTitle')}
              value={preset}
              onChange={(value) => {
                const selected = themePresets.find((item) => item.id === value);
                if (selected) setPreset(selected.id);
              }}
              options={themePresets.map((item) => ({
                value: item.id,
                label: t(item.labelKey, {
                  defaultValue:
                    item.id.charAt(0).toUpperCase() + item.id.slice(1),
                }),
              }))}
            />
          </Setting>
          {locales.length > 1 ? (
            <Setting
              title={t('actions.language', { defaultValue: 'Language' })}
            >
              <SegmentedButtons
                ariaLabel={t('actions.language', { defaultValue: 'Language' })}
                value={locale}
                disabled={switching}
                onChange={handleLocaleChange}
                options={locales.map((definition) => ({
                  value: definition.locale,
                  label: definition.label,
                }))}
              />
            </Setting>
          ) : null}
          <SavedTables />
        </div>
        <LivePreview
          dark={dark}
          dense={preset === 'compact'}
          label={`${modeLabel}, ${presetLabel}`}
        />
      </div>
    </PageContainer>
  );
}

/** How many rows of a list a screen shows in each density, from this window's size (the preview's one sentence). */
function rowsFor(height: number, rowHeight: number): number {
  return Math.max(1, Math.floor((height - 260) / rowHeight));
}

const SAMPLE = [
  ['PC-0412', 'Trả tiền điện tháng 11', '12/12/2026', '4.320.000'],
  ['PC-0411', 'Tạm ứng công tác Đà Nẵng', '12/12/2026', '8.000.000'],
  ['PC-0410', 'Mua văn phòng phẩm', '11/12/2026', '1.245.000'],
  ['PC-0409', 'Phí chuyển khoản', '11/12/2026', '22.000'],
  ['PC-0408', 'Trả lương thời vụ', '10/12/2026', '15.600.000'],
  ['PC-0407', 'Thuê kho tháng 12', '10/12/2026', '28.000.000'],
  ['PC-0406', 'Sửa máy in tầng 2', '09/12/2026', '650.000'],
] as const;

/**
 * A payment-voucher list drawn in the colour mode and density chosen now: the block takes the `dark` class when the
 * mode is dark, so the page's own tokens show the other mode inside it (the drawing shows exactly this).
 */
function LivePreview({
  dark,
  dense,
  label,
}: {
  readonly dark: boolean;
  readonly dense: boolean;
  readonly label: string;
}): ReactElement {
  const { t } = useTranslation();
  const head = ['no', 'text', 'date', 'amount'] as const;
  return (
    <section aria-label={t('personal.me.appearance.previewTitle')}>
      <div className='mb-2 flex items-baseline justify-between gap-3'>
        <SectionTitle>{t('personal.me.appearance.previewTitle')}</SectionTitle>
        <span className='text-12 text-muted-foreground'>
          {t('personal.me.appearance.previewHint')}
        </span>
      </div>
      <div
        className={cn(
          'overflow-hidden rounded-xl border bg-card text-card-foreground',
          dark && 'dark',
        )}
      >
        <div className='text-14 flex items-center justify-between gap-3 border-b px-3 py-2.5 font-semibold'>
          {t('personal.me.appearance.voucher')}
          <span className='text-12 font-normal text-muted-foreground'>
            {label}
          </span>
        </div>
        <table
          data-testid='appearance-preview'
          className='text-14 w-full border-collapse'
        >
          <thead>
            <tr className='h-8 border-b bg-muted/40 text-left text-muted-foreground'>
              {head.map((key, index) => (
                <th
                  key={key}
                  scope='col'
                  className={cn(
                    'border-r px-2.5 font-normal last:border-r-0',
                    index === 3 && 'text-right',
                  )}
                >
                  {t(`personal.me.appearance.cols.${key}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SAMPLE.map((row) => (
              <tr
                key={row[0]}
                className={cn(
                  'border-b last:border-b-0',
                  dense ? 'h-8' : 'h-9',
                )}
              >
                {row.map((cell, index) => (
                  <td
                    key={cell}
                    className={cn(
                      'border-r px-2.5 last:border-r-0',
                      index === 0 && 'font-medium text-primary',
                      index === 3 && 'text-right tabular-nums',
                    )}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** One setting of the list: its name (and what it means for this screen) on the left, the control on the right. */
function Setting({
  title,
  hint,
  children,
}: {
  readonly title: string;
  readonly hint?: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3'>
      <div className='min-w-0 flex-1 basis-40'>
        <p className='text-sm font-semibold'>{title}</p>
        {hint ? <p className='text-12 text-muted-foreground'>{hint}</p> : null}
      </div>
      {children}
    </div>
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
  const [open, setOpen] = useState(false);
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
    <section className='flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3'>
      <p className='min-w-0 flex-1 basis-40 text-sm font-semibold'>
        {t('personal.me.appearance.tables', { count: saved.data.length })}
      </p>
      <Button
        variant='outline'
        className='pointer-coarse:min-h-11'
        onClick={() => setOpen(true)}
      >
        {t('personal.me.appearance.review')}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className='gap-0 p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md'>
          <SheetHeader className='px-4 pt-4 pb-2'>
            <SheetTitle>
              {t('personal.me.appearance.tables', { count: saved.data.length })}
            </SheetTitle>
          </SheetHeader>
          <ul className='min-h-0 flex-1 divide-y overflow-y-auto px-4 pb-4'>
            {saved.data.map((item) => (
              <li
                key={item.tableId}
                className='flex min-h-8 pointer-coarse:min-h-11 items-center justify-between gap-3'
              >
                <span className='text-14 min-w-0 break-words'>
                  {item.tableId}
                </span>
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
        </SheetContent>
      </Sheet>
    </section>
  );
}

/**
 * The mode as a picture: sun on a warm field, moon on a dusk field, both halves for "system". The page's own tokens
 * cannot be shown in the other mode (the theme switches on the document, not on a block), so the tiles say it with
 * the tone colours that stay the same in both modes.
 */
function ModePreview({ mode }: { readonly mode: 'light' | 'dark' | 'system' }) {
  const sun = (
    <span className='grid h-10 flex-1 place-items-center bg-tone-amber-surface text-tone-amber-foreground'>
      <Sun aria-hidden className='size-6' />
    </span>
  );
  const moon = (
    <span className='grid h-10 flex-1 place-items-center bg-tone-violet-surface text-tone-violet-foreground'>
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

interface Option {
  readonly value: string;
  readonly label: ReactNode;
  readonly preview: ReactNode;
}

interface ChoicesProps {
  readonly legend: ReactNode;
  readonly value: string;
  readonly disabled?: boolean;
  readonly onChange: (value: string) => void;
  readonly options: readonly Option[];
}

/** One row of picture tiles: a native radio inside each tile, so the keyboard and the screen reader get it free. */
function Choices({
  legend,
  value,
  disabled,
  onChange,
  options,
}: ChoicesProps): ReactElement {
  const groupId = useId();
  return (
    <fieldset disabled={disabled} className='px-4 py-3 disabled:opacity-60'>
      <legend className='sr-only'>{legend}</legend>
      <p className='mb-2 text-sm font-semibold'>{legend}</p>
      <div className='grid grid-cols-3 gap-2'>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <label
              key={option.value}
              className={cn(
                'relative flex min-h-8 pointer-coarse:min-h-11 cursor-pointer flex-col overflow-hidden rounded-md border bg-background transition-colors hover:bg-hover/60',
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
              <span className='px-2.5 py-1.5 text-sm font-medium'>
                {option.label}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
