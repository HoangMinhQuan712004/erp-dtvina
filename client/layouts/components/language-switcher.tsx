import { useAppLocale } from '@nocobase/app-plugin-i18n/client';
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronRight, Languages } from 'lucide-react';
import type { ReactElement } from 'react';

import {
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '#components/ui/dropdown-menu';
import { cn } from 'cn';

import { useLocaleChange } from './use-locale-change.js';

export interface LanguageSwitcherProps {
  readonly className?: string;
  /**
   * Application change (tablet layout): on a phone the account menu drills in rather than opening a flyout. `onOpen`
   * draws the entry as a row that opens the choices in the menu's place; `inline` draws only the choices.
   */
  readonly onOpen?: () => void;
  readonly inline?: boolean;
}

/** Account-menu language choices; the plugin owns persistence and resource loading. */
export function LanguageSwitcher({
  className,
  onOpen,
  inline = false,
}: LanguageSwitcherProps): ReactElement | null {
  const { locale, locales, switching } = useAppLocale();
  const { t } = useTranslation();
  const handleLocaleChange = useLocaleChange();

  // With one language there is nothing to choose.
  if (locales.length < 2) return null;

  const current =
    locales.find((definition) => definition.locale === locale)?.label ?? locale;
  const label = (
    <>
      <Languages aria-hidden='true' className='size-4' />
      <span className='flex-1'>
        {t('actions.language', { defaultValue: 'Language' })}
      </span>
      <span className='text-muted-foreground'>{current}</span>
    </>
  );
  if (onOpen)
    return (
      <DropdownMenuItem
        className={cn('gap-2', className)}
        closeOnClick={false}
        disabled={switching}
        onClick={onOpen}
      >
        {label}
        <ChevronRight aria-hidden='true' className='size-4' />
      </DropdownMenuItem>
    );

  const choices = (
    <DropdownMenuRadioGroup value={locale} onValueChange={handleLocaleChange}>
      {locales.map((definition) => (
        <DropdownMenuRadioItem
          closeOnClick
          key={definition.locale}
          value={definition.locale}
          disabled={switching}
        >
          {definition.label}
        </DropdownMenuRadioItem>
      ))}
    </DropdownMenuRadioGroup>
  );
  if (inline) return choices;

  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger
        className={cn('gap-2', className)}
        disabled={switching}
      >
        {label}
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>{choices}</DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
