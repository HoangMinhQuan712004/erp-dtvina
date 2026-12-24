/**
 * Phòng, Vai trò, Trạng thái beside the search of Người dùng (mockup `mo-nguoi-dung`, `fullEntry` off): each is one
 * pick from a list, the button reading what is picked. They write the same conditions as the "Lọc" menu.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { ChevronDownIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { ChoiceCombobox } from '#components/choice-combobox';
import { Button } from '#components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '#components/ui/dropdown-menu';

export interface QuickFilter {
  readonly key: string;
  readonly label: string;
  /** The picked value, empty for everyone. */
  readonly value: string;
  readonly options: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  readonly onPick: (value: string) => void;
  /** What the empty choice is called when it is not everyone ("Đang dùng"). */
  readonly allLabel?: string;
  /** A short fixed list (status): a plain menu. Lists of records have a search box. */
  readonly fixed?: boolean;
}

export function QuickFilters({
  filters,
}: {
  readonly filters: readonly QuickFilter[];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      {filters.map((filter) => {
        const picked = filter.options.find((one) => one.value === filter.value);
        if (!filter.fixed)
          return (
            <ChoiceCombobox
              key={filter.key}
              label={filter.label}
              value={filter.value}
              options={[
                { value: '', label: t('shortForms.userCells.all') },
                ...filter.options,
              ]}
              display={
                <span className='block max-w-40 truncate'>
                  {picked?.label ?? filter.label}
                </span>
              }
              onChange={filter.onPick}
              className={cn(
                'w-auto shrink-0 border-border text-foreground',
                picked && 'bg-muted',
              )}
            />
          );
        return (
          <DropdownMenu key={filter.key}>
            <DropdownMenuTrigger
              render={
                <Button
                  variant='outline'
                  className={cn(
                    '!border-border !text-foreground',
                    picked && 'bg-muted',
                  )}
                  aria-label={
                    picked ? `${filter.label}: ${picked.label}` : filter.label
                  }
                />
              }
            >
              <span className='max-w-40 truncate'>
                {picked?.label ?? filter.label}
              </span>
              <ChevronDownIcon aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent className='max-h-80 w-auto min-w-48'>
              <DropdownMenuRadioGroup
                value={filter.value}
                onValueChange={(value) => filter.onPick(String(value))}
              >
                <DropdownMenuRadioItem value=''>
                  {filter.allLabel ?? t('shortForms.userCells.all')}
                </DropdownMenuRadioItem>
                {filter.options.map((option) => (
                  <DropdownMenuRadioItem
                    key={option.value}
                    value={option.value}
                  >
                    {option.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        );
      })}
    </>
  );
}
