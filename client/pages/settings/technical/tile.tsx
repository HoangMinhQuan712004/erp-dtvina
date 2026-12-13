import type { LucideIcon } from 'lucide-react';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import type { Tone } from '#components/tone';

/**
 * One figure of the System status tabs (vong-3/tinh-trang-ai v3): an icon, what is counted, the number, and one muted
 * line under it. Shared by Việc nền, Lưu trữ tệp, Xác thực and the other tabs, so the tiles look alike on every tab.
 */
export function Tile({
  icon,
  tone,
  label,
  value,
  hint,
  extra,
  onClick,
}: {
  readonly icon: LucideIcon;
  readonly tone: Tone;
  readonly label: string;
  readonly value: string;
  readonly hint?: ReactNode;
  readonly extra?: ReactNode;
  readonly onClick?: () => void;
}): ReactElement {
  const body = (
    <>
      <IconTile icon={icon} tone={tone} size={32} />
      <span className='flex min-w-0 flex-1 flex-col gap-0.5 text-left'>
        <span className='text-xs text-muted-foreground'>{label}</span>
        <span className='flex items-end justify-between gap-2'>
          <span className='text-20 leading-7 font-semibold tabular-nums'>
            {value}
          </span>
          {extra}
        </span>
        {hint ? (
          <span className='text-xs text-muted-foreground'>{hint}</span>
        ) : null}
      </span>
    </>
  );
  const className =
    'flex min-w-0 items-start gap-3 rounded-lg border bg-card p-4';
  return onClick ? (
    <button
      type='button'
      onClick={onClick}
      className={cn(
        className,
        'cursor-pointer hover:bg-foreground/[0.03] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none',
      )}
    >
      {body}
    </button>
  ) : (
    <div className={className}>{body}</div>
  );
}
