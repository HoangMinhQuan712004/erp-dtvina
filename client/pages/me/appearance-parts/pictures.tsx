/**
 * The pictures to choose from, drawn in html. The two colour modes keep their own fixed colours whatever the page is
 * in, which the theme tokens cannot do.
 */
import type { CSSProperties, ReactElement } from 'react';
import { cn } from 'cn';

const PALETTE = {
  light: {
    '--m-bg': '#fff',
    '--m-side': '#f1f5f9',
    '--m-soft': '#cbd5e1',
    '--m-ink': '#334155',
    '--m-main': '#2563eb',
    '--m-ring': '#dbe7fb',
    '--m-line': '#e8edf4',
    '--m-edge': '#d5deea',
  },
  dark: {
    '--m-bg': '#0b1220',
    '--m-side': '#131f36',
    '--m-soft': '#33435f',
    '--m-ink': '#cbd5e1',
    '--m-main': '#60a5fa',
    '--m-ring': '#1e3158',
    '--m-line': '#1d2a42',
    '--m-edge': '#26344d',
  },
} as const;

function Screen({ tone }: { readonly tone: 'light' | 'dark' }): ReactElement {
  return (
    <span
      style={PALETTE[tone] as CSSProperties}
      className='flex h-[112px] overflow-hidden rounded-t-[9px] border border-b-0 border-(--m-edge) bg-(--m-bg)'
    >
      <span className='flex w-6 shrink-0 flex-col items-center gap-2 bg-(--m-side) pt-2'>
        <i className='size-[10px] scale-90 rotate-45 rounded-[2px] bg-(--m-main)' />
        <i className='size-[9px] rounded-[3px] bg-(--m-soft)' />
        <i className='size-[9px] rounded-[3px] bg-(--m-main)' />
        <i className='size-[9px] rounded-[3px] bg-(--m-soft)' />
        <i className='size-[9px] rounded-[3px] bg-(--m-soft)' />
      </span>
      <span className='flex min-w-0 flex-1 flex-col gap-2 px-2.5 py-2'>
        <span className='flex justify-between'>
          <i className='h-[7px] w-11 rounded-[3px] bg-(--m-ink)' />
          <i className='h-[9px] w-[22px] rounded-[3px] bg-(--m-main)' />
        </span>
        <span className='flex gap-[7px]'>
          <span className='flex h-10 flex-[1.6] items-end gap-1 rounded-[5px] border border-(--m-line) px-[7px] py-[5px]'>
            {[40, 65, 52, 88, 70].map((height, index) => (
              <i
                key={height}
                style={{ height: `${height}%` }}
                className={cn(
                  'flex-1 rounded-t-[2px]',
                  index % 2 ? 'bg-(--m-main)' : 'bg-[#f59e0b]',
                )}
              />
            ))}
          </span>
          <span className='grid h-10 flex-1 place-items-center rounded-[5px] border border-(--m-line)'>
            <svg viewBox='0 0 36 36' className='size-[30px]' fill='none'>
              <circle
                cx='18'
                cy='18'
                r='13'
                strokeWidth='7'
                className='stroke-(--m-ring)'
              />
              <circle
                cx='18'
                cy='18'
                r='13'
                strokeWidth='7'
                stroke='#14b8a6'
                strokeDasharray='52 82'
                transform='rotate(-90 18 18)'
              />
            </svg>
          </span>
        </span>
        <span className='flex flex-col'>
          {[
            [62, '#22c55e'],
            [48, '#f59e0b'],
            [70, '#3b82f6'],
          ].map(([width, color]) => (
            <span
              key={color}
              className='flex h-3 items-center justify-between border-t border-(--m-line)'
            >
              <i
                style={{ width: `${width}%` }}
                className='h-1 rounded-[2px] bg-(--m-soft)'
              />
              <i
                style={{ background: color as string }}
                className='h-1.5 w-5 rounded-[2px]'
              />
            </span>
          ))}
        </span>
      </span>
    </span>
  );
}

export function ModePicture({
  mode,
}: {
  readonly mode: 'light' | 'dark' | 'system';
}): ReactElement {
  return (
    <span className='bg-muted/50 block h-[126px] overflow-hidden px-[15px] pt-[13px]'>
      {mode === 'system' ? (
        <span className='relative block'>
          <Screen tone='light' />
          <span className='absolute inset-0 [clip-path:polygon(58%_0,100%_0,100%_100%,42%_100%)]'>
            <Screen tone='dark' />
          </span>
        </span>
      ) : (
        <Screen tone={mode} />
      )}
    </span>
  );
}

const ROWS = [
  ['BG-0047', 'Tân Phát', '215.000.000'],
  ['BG-0046', 'Đại Đồng', '38.400.000'],
  ['BG-0045', 'Minh Long', '9.250.000'],
  ['BG-0044', 'Hoà Phát', '71.000.000'],
  ['BG-0043', 'An Bình', '12.600.000'],
] as const;

/** A few rows of a list at the chosen height. */
export function RowsPicture({
  dense,
}: {
  readonly dense: boolean;
}): ReactElement {
  return (
    <span
      aria-hidden
      className='bg-muted/50 block h-[126px] overflow-hidden px-[15px] pt-[13px]'
    >
      <span className='bg-card block h-[114px] overflow-hidden rounded-t-[9px] border border-b-0 text-[11.5px]'>
        {ROWS.slice(0, dense ? 5 : 4).map(([code, name, amount]) => (
          <span
            key={code}
            className={cn(
              'flex items-center border-b px-2.5',
              dense ? 'h-[21px]' : 'h-[29px]',
            )}
          >
            <b className='text-primary w-[66px] shrink-0'>{code}</b>
            <span className='min-w-0 flex-1 truncate'>{name}</span>
            <span className='tabular-nums'>{amount}</span>
          </span>
        ))}
      </span>
    </span>
  );
}
