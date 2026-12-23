/** "Lọc": words, the kind of work and "chỉ việc trễ hạn", over the rows already read. */
import { useTranslation } from '@nocobase/i18n/client';
import { Funnel } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#components/ui/popover';

import { isFiltered, NO_FILTER, type WorkFilterValue } from './filter-model.js';

export function WorkFilter({
  value,
  kinds,
  onChange,
}: {
  readonly value: WorkFilterValue;
  readonly kinds: readonly { readonly id: string; readonly label: string }[];
  readonly onChange: (value: WorkFilterValue) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const active = isFiltered(value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            variant='ghost'
            size='icon'
            aria-label={t('workPage.actions.filter')}
            title={t('workPage.actions.filter')}
            data-active-filter={active || undefined}
            className='size-9 text-muted-foreground pointer-coarse:size-11 data-active-filter:bg-primary/10 data-active-filter:text-primary'
          />
        }
      >
        <Funnel aria-hidden />
      </PopoverTrigger>
      <PopoverContent align='start' className='w-72 gap-3 p-3'>
        <Input
          value={value.text}
          placeholder={t('workPage.filter.search')}
          aria-label={t('workPage.filter.search')}
          onChange={(event) =>
            onChange({ ...value, text: event.target.value })
          }
        />
        {kinds.length > 1 ? (
          <fieldset className='grid gap-1'>
            <legend className='mb-1 text-sm text-muted-foreground'>
              {t('workPage.filter.kind')}
            </legend>
            {kinds.map((kind) => (
              <label
                key={kind.id}
                className='flex min-h-8 items-center gap-2 pointer-coarse:min-h-11'
              >
                <Checkbox
                  checked={value.kinds.includes(kind.id)}
                  onCheckedChange={(checked) =>
                    onChange({
                      ...value,
                      kinds: checked
                        ? [...value.kinds, kind.id]
                        : value.kinds.filter((id) => id !== kind.id),
                    })
                  }
                />
                {kind.label}
              </label>
            ))}
          </fieldset>
        ) : null}
        <label className='flex min-h-8 items-center gap-2 pointer-coarse:min-h-11'>
          <Checkbox
            checked={value.overdue}
            onCheckedChange={(checked) =>
              onChange({ ...value, overdue: Boolean(checked) })
            }
          />
          {t('workPage.filter.overdue')}
        </label>
        {active ? (
          <Button variant='outline' onClick={() => onChange(NO_FILTER)}>
            {t('workPage.actions.clearFilter')}
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
