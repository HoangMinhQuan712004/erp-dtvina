import { LayoutGridIcon } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import type { Tone } from '#components/tone';

import type { Entry } from './entry-pick.js';

const TONES: readonly Tone[] = ['green', 'blue', 'orange', 'teal', 'violet', 'rose'];

const TONE_TILE: Record<string, string> = {
  green: 'bg-tone-green-surface text-tone-green-foreground',
  blue: 'bg-tone-blue-surface text-tone-blue-foreground',
  orange: 'bg-tone-orange-surface text-tone-orange-foreground',
  teal: 'bg-tone-teal-surface text-tone-teal-foreground',
  violet: 'bg-tone-violet-surface text-tone-violet-foreground',
  rose: 'bg-tone-rose-surface text-tone-rose-foreground',
};

/** Up to six doors with a picture: a grid of three, each its own colour; the shade only shows under the pointer. */
export function EntryTiles({
  entries,
  label,
}: {
  readonly entries: readonly Entry[];
  readonly label: string;
}): ReactElement {
  return (
    <nav
      aria-label={label}
      className='grid grid-cols-3 gap-x-1 gap-y-0.5 px-2 pt-1 pb-2.5'
    >
      {entries.map((entry, at) => {
        const Icon = entry.icon ?? LayoutGridIcon;
        return (
          <Link
            key={entry.to}
            to={entry.to}
            title={entry.title}
            className='flex flex-col items-center gap-1.5 rounded-xl px-1 pt-2.5 pb-2 text-center outline-none hover:bg-hover focus-visible:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:min-h-24'
          >
            <span
              aria-hidden
              className={cn(
                'grid size-[44px] place-items-center rounded-[12px] [&>svg]:size-[21px]',
                TONE_TILE[TONES[at % TONES.length]],
              )}
            >
              <Icon />
            </span>
            <span className='line-clamp-2 text-13 leading-4 font-semibold'>
              {entry.title}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
