import type { ReactElement, ReactNode } from 'react';

import { cn } from 'cn';
import { Switch } from '#components/ui/switch';

/**
 * A yes/no switch whose whole row is the target (components.md, "Công tắc trên màn chạm"). The shadcn `Switch` is 32 by
 * 18px and is not edited by hand, so this wraps it: the row is a `<label>` for the switch, so a tap on the text or
 * the empty space beside the switch toggles it, and on a touch screen the switch's own hit area grows to 44px high
 * (its `after:` pseudo-element) and the row is at least 44px.
 */
export function TouchSwitch({
  id,
  checked,
  onCheckedChange,
  label,
  ariaLabel,
  describedBy,
  disabled,
  className,
}: {
  readonly id: string;
  readonly checked: boolean;
  readonly onCheckedChange: (checked: boolean) => void;
  /** The text beside the switch; tapping it toggles. */
  readonly label?: ReactNode;
  /** Names the switch when `label` is not its name, as in a form field whose label stands above. */
  readonly ariaLabel?: string;
  readonly describedBy?: string;
  readonly disabled?: boolean;
  readonly className?: string;
}): ReactElement {
  return (
    <label
      htmlFor={id}
      data-slot='touch-switch'
      className={cn(
        'flex min-h-9 cursor-pointer items-center gap-2 text-sm pointer-coarse:min-h-11',
        disabled && 'cursor-default opacity-60',
        className,
      )}
    >
      <Switch
        id={id}
        aria-label={ariaLabel}
        aria-describedby={describedBy}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onCheckedChange}
        className='pointer-coarse:after:-inset-y-[13px]'
      />
      {label}
    </label>
  );
}
