import type { ReactElement } from 'react';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

/**
 * The list of the language choice on the sign-in page: the application's own list, never the browser's. Loaded when the
 * choice is first pointed at or pressed, so the page's first download does not carry it; it opens as it appears.
 */
export default function LanguageList({
  label,
  value,
  items,
  disabled,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly items: readonly { readonly value: string; readonly label: string }[];
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
}): ReactElement {
  return (
    <Select
      defaultOpen
      disabled={disabled}
      items={items}
      onValueChange={(next) => onChange(String(next))}
      value={value}
    >
      <SelectTrigger aria-label={label} className='login-lang-button'>
        <SelectValue />
      </SelectTrigger>
      <SelectContent
        align='end'
        alignItemWithTrigger={false}
        className='w-max min-w-36'
      >
        {items.map((item) => (
          <SelectItem
            className='max-sm:min-h-11 pointer-coarse:min-h-11'
            key={item.value}
            value={item.value}
          >
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
