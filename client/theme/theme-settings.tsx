import { ChevronRight, Monitor, Moon, Palette, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import {
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '#components/ui/dropdown-menu';
import { LIGHT_ONLY } from '../project/dtvina/light-only';
import { useThemePreset } from './theme-context';
import { themePresets } from './theme-presets';

const COLOR_MODES = [
  { id: 'light', icon: Sun },
  { id: 'dark', icon: Moon },
  { id: 'system', icon: Monitor },
] as const;

/**
 * Account-menu appearance choices; the existing providers own persistence.
 *
 * Application change (tablet layout, .agents/rules/shell.md#tablet-layout): on a phone a flyout submenu covered the
 * rest of the account menu, so the menu drills in instead. `onOpen` draws the entry as a plain row that opens the
 * choices in the menu's place, and `inline` draws only the choices; without either it is the template's submenu.
 */
export function ThemeSettings({
  inline = false,
  onOpen,
}: {
  readonly inline?: boolean;
  readonly onOpen?: () => void;
} = {}): ReactElement {
  const { theme, setTheme } = useTheme();
  const { preset, setPreset } = useThemePreset();
  const { t } = useTranslation();
  const title = t('appearance.title', { defaultValue: 'Theme' });

  if (onOpen)
    return (
      <DropdownMenuItem className='gap-2' closeOnClick={false} onClick={onOpen}>
        <Palette aria-hidden='true' className='size-4' />
        <span className='flex-1'>{title}</span>
        <ChevronRight aria-hidden='true' className='size-4' />
      </DropdownMenuItem>
    );

  const choices = (
    <>
      {/* Project edition: dtvina. No colour mode to choose; not indented, so a merge stays clean. */}
      {LIGHT_ONLY ? null : (<>
      <DropdownMenuRadioGroup
        value={theme}
        onValueChange={(value) => setTheme(String(value))}
        aria-label={t('appearance.mode', { defaultValue: 'Color mode' })}
      >
        <DropdownMenuLabel>
          {t('appearance.mode', { defaultValue: 'Color mode' })}
        </DropdownMenuLabel>
        {COLOR_MODES.map(({ id: mode, icon: ModeIcon }) => (
          <DropdownMenuRadioItem key={mode} value={mode} closeOnClick={false}>
            <ModeIcon aria-hidden='true' className='size-4' />
            {t('appearance.' + mode, {
              defaultValue: mode[0].toUpperCase() + mode.slice(1),
            })}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator />
      </>)}
      <DropdownMenuRadioGroup
        value={preset}
        onValueChange={(value) => {
          const selected = themePresets.find((item) => item.id === value);
          if (selected) setPreset(selected.id);
        }}
        aria-label={t('appearance.preset', { defaultValue: 'Theme' })}
      >
        <DropdownMenuLabel>
          {t('appearance.preset', { defaultValue: 'Theme' })}
        </DropdownMenuLabel>
        {themePresets.map((item) => (
          <DropdownMenuRadioItem
            key={item.id}
            value={item.id}
            closeOnClick={false}
          >
            {t(item.labelKey, {
              defaultValue: item.id.charAt(0).toUpperCase() + item.id.slice(1),
            })}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  );
  if (inline) return choices;

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger className='gap-2'>
        <Palette aria-hidden='true' className='size-4' />
        {title}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className='min-w-44'>
        {choices}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
