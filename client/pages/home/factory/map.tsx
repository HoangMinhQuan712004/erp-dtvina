import { useTranslation } from '@nocobase/i18n/client';
import {
  Building2Icon,
  FactoryIcon,
  ShoppingBasketIcon,
  ShoppingCartIcon,
  WarehouseIcon,
  type LucideIcon,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import dayPicture from './nha-may.webp';
import nightPicture from './nha-may-dem.webp';
import {
  MAP_HEIGHT,
  MAP_RATIO,
  MAP_WIDTH,
  PLACES,
  type ZoneKey,
} from './model.js';

const ICONS: Record<ZoneKey, LucideIcon> = {
  purchasing: ShoppingBasketIcon,
  sales: ShoppingCartIcon,
  stock: WarehouseIcon,
  manufacturing: FactoryIcon,
  assets: Building2Icon,
};

/** Whether the screen is dark, known on the first draw so the wrong picture is never fetched. */
function useDark(): boolean {
  const { resolvedTheme } = useTheme();
  if (resolvedTheme) return resolvedTheme === 'dark';
  return typeof document === 'undefined'
    ? false
    : document.documentElement.classList.contains('dark');
}

export interface MapZone {
  readonly key: ZoneKey;
  readonly name: string;
  /** Without a figure: the person has a place in the module but no work in it to count. */
  readonly total?: number;
  readonly late?: number;
}

/**
 * The factory: one picture of the shop floor with a label pinned on each area and its floor drawn over it. A label is a
 * real button (keyboard, name that says what it holds); pressing the floor of an area on the picture does the same. The
 * picture of the mode in use is the only one fetched, and the labels stand where the area is whatever the size of the
 * picture, so none can cover another down to a phone (mau-trang-chu/ve-5.mjs, nm-sang.png.json).
 */
export function FactoryMap({
  zones,
  selected,
  onPick,
}: {
  readonly zones: readonly MapZone[];
  readonly selected: ZoneKey | null;
  readonly onPick: (key: ZoneKey) => void;
}): ReactElement {
  const { t } = useTranslation();
  const dark = useDark();
  return (
    <div
      role='group'
      aria-label={t('homeFactory.mapLabel')}
      data-slot='factory-map'
      style={{ aspectRatio: MAP_RATIO }}
      className='relative w-full select-none'
    >
      <img
        src={dark ? nightPicture : dayPicture}
        width={MAP_WIDTH}
        height={MAP_HEIGHT}
        alt=''
        decoding='async'
        fetchPriority='high'
        draggable={false}
        // The edges fade into the page, so no straight cut shows where the picture is smaller than its room.
        className='absolute inset-0 size-full [mask-composite:intersect] [mask-image:linear-gradient(to_bottom,black_94%,transparent),linear-gradient(to_right,transparent,black_5%,black_94%,transparent)]'
      />
      <svg
        aria-hidden
        viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`}
        preserveAspectRatio='none'
        className='absolute inset-0 size-full'
      >
        {zones.map((zone) => (
          <polygon
            key={zone.key}
            data-zone={zone.key}
            points={PLACES[zone.key].floor.map((p) => p.join(',')).join(' ')}
            onClick={() => onPick(zone.key)}
            className={cn(
              'cursor-pointer transition-[fill] duration-150',
              selected === zone.key
                ? 'fill-primary/16'
                : 'fill-transparent hover:fill-primary/8',
            )}
          />
        ))}
      </svg>
      {zones.map((zone) => {
        const Icon = ICONS[zone.key];
        const [x, y] = PLACES[zone.key].pin;
        const chosen = selected === zone.key;
        return (
          <button
            key={zone.key}
            type='button'
            data-zone={zone.key}
            aria-pressed={chosen}
            aria-label={
              zone.total === undefined
                ? zone.name
                : zone.late
                  ? t('homeFactory.zoneLabelLate', {
                      name: zone.name,
                      count: zone.total,
                      late: zone.late,
                    })
                  : t('homeFactory.zoneLabel', {
                      name: zone.name,
                      count: zone.total,
                    })
            }
            onClick={() => onPick(zone.key)}
            style={{
              left: `${(x / MAP_WIDTH) * 100}%`,
              top: `${(y / MAP_HEIGHT) * 100}%`,
            }}
            // The label stands above its point with a small arrow; on a phone, where the picture is small, it sits over the
            // point. The hit area is wider than the drawn label (`before`) so a finger meets it.
            className={cn(
              'group absolute z-10 flex -translate-x-1/2 -translate-y-full cursor-pointer items-center pb-2.25 outline-none',
              'max-sm:h-11 max-sm:-translate-y-[calc(50%+10px)] max-sm:pb-0',
              'before:absolute before:-inset-x-1 before:inset-y-[-6px] before:content-[""]',
            )}
          >
            <span
              className={cn(
                'relative flex h-9.5 items-center gap-2 rounded-[11px] py-0 pr-1.5 pl-2 whitespace-nowrap shadow-lg ring-1 ring-foreground/10',
                'max-sm:h-8 max-sm:gap-1.5 max-sm:rounded-[9px] max-sm:pr-1.25 max-sm:pl-2.25',
                'group-focus-visible:ring-3 group-focus-visible:ring-ring',
                chosen
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-card text-foreground',
              )}
            >
              <Icon
                aria-hidden
                className={cn(
                  'size-4 shrink-0 max-sm:hidden',
                  chosen ? 'text-primary-foreground' : 'text-primary',
                )}
              />
              <b className='text-sm font-semibold max-sm:text-13'>
                {zone.name}
              </b>
              {zone.total === undefined ? null : (
                <em
                  className={cn(
                    'grid h-6.5 min-w-7 place-items-center rounded-[7px] px-1.75 text-14 font-bold not-italic tabular-nums max-sm:h-auto max-sm:min-w-0 max-sm:rounded-[6px] max-sm:px-1.5 max-sm:py-0.5 max-sm:text-13',
                    chosen
                      ? 'bg-primary-foreground text-primary'
                      : 'bg-accent text-accent-foreground',
                  )}
                >
                  {zone.total}
                </em>
              )}
            </span>
            <i
              aria-hidden
              className={cn(
                'absolute bottom-0.75 left-1/2 -ml-1.5 size-3 rotate-45 rounded-[2px] shadow-md max-sm:hidden',
                chosen ? 'bg-primary' : 'bg-card',
              )}
            />
          </button>
        );
      })}
    </div>
  );
}
