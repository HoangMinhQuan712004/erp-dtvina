import { useEffect, useRef, type ReactElement } from 'react';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { useItemUnits } from '#hooks/use-item-units';
import { cn } from '#lib/utils';

/**
 * The unit of a line that names an item: only the units the item has a factor for. An empty value reads as the stock unit, which
 * is what the server takes it to be. An item counted in one unit shows that unit as plain text.
 * `onChange` also says what one of the chosen unit is worth in the stock unit.
 */
export function ItemUnitSelect({
  itemId,
  value,
  onChange,
  label,
  id,
  invalid,
  describedBy,
  disabled,
  bare,
  className,
  fill,
}: {
  readonly itemId: string | undefined;
  readonly value: string;
  readonly onChange: (next: string, factor?: number) => void;
  readonly label: string;
  readonly id?: string;
  readonly invalid?: boolean;
  readonly describedBy?: string;
  readonly disabled?: boolean;
  /** A cell of a wide table: no frame until hovered. */
  readonly bare?: boolean;
  readonly className?: string;
  /** Writes the stock unit into an empty cell once it is known, so that two lines of one item and unit compare equal. */
  readonly fill?: boolean;
}): ReactElement {
  const found = useItemUnits(itemId);
  const items = (found?.units ?? []).map((unit) => ({
    value: unit.uom,
    label: unit.name,
  }));
  const chosen = value || found?.stockUom || '';
  const missing = fill && itemId && !value ? found?.stockUom : undefined;
  const write = useRef(onChange);
  useEffect(() => {
    write.current = onChange;
  });
  useEffect(() => {
    if (missing) write.current(missing, 1);
  }, [missing]);
  if (items.length < 2)
    return (
      // A long unit name wraps (it never leaves the cell or the card, rule 22) and says itself whole in the title.
      <span
        id={id}
        title={items[0]?.label}
        className={cn('min-w-0 break-words text-muted-foreground', className)}
      >
        {items[0]?.label ?? ''}
      </span>
    );
  return (
    <Select
      value={chosen}
      onValueChange={(next) =>
        onChange(
          String(next),
          found?.units.find((unit) => unit.uom === next)?.factor,
        )
      }
      items={items}
      disabled={disabled}
    >
      <SelectTrigger
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        className={cn(
          'w-full',
          bare &&
            'border-transparent bg-transparent hover:border-input aria-invalid:border-destructive',
          className,
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** The same unit where the line is only read. */
export function ItemUnitName({
  itemId,
  value,
}: {
  readonly itemId: string | undefined;
  readonly value: string;
}): ReactElement {
  const found = useItemUnits(itemId);
  const chosen = value || found?.stockUom;
  return <>{found?.units.find((unit) => unit.uom === chosen)?.name ?? ''}</>;
}
