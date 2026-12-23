/** "Sơ đồ" (mock `mo-tc-7`): the units as a tree, to look at and print. A click goes to the unit's card. */
import { useTranslation } from '@nocobase/i18n/client';
import { PlusIcon } from 'lucide-react';
import { useLayoutEffect, useRef, type ReactElement } from 'react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { PersonAvatar } from '#components/person-avatar';

import { ordered, unitsUnder, type GridUnit } from './data.js';
import {
  isSubUnit,
  toneOfUnit,
  unitIcon,
  useOrgScreen,
} from './model.js';

function Node({
  unit,
  onPick,
}: {
  readonly unit: GridUnit;
  readonly onPick: (unitId: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, users } = useOrgScreen();
  const own = draft.units.get(unit.id)!;
  const sub = isSubUnit(grid, unit.id);
  const rest = ordered(own, users).filter((id) => id !== own.head);
  return (
    <button
      type='button'
      className='grid w-48 gap-2.5 rounded-2xl border bg-card p-3 text-left outline-none hover:border-primary focus-visible:ring-2 focus-visible:ring-ring'
      onClick={() => onPick(unit.id)}
    >
      <span className='flex min-w-0 items-center gap-2.5'>
        {sub ? null : (
          <IconTile
            icon={unitIcon(unit.title)}
            tone={toneOfUnit(grid.units, unit.id)}
            size={32}
          />
        )}
        <b className='min-w-0 flex-1 text-[0.9375rem] leading-snug break-words'>
          {unit.title}
        </b>
        <span className='text-[0.8125rem] text-muted-foreground'>
          {own.members.size}
        </span>
      </span>
      {own.head ? (
        <span className='flex min-w-0 items-center gap-2'>
          <PersonAvatar
            id={own.head}
            name={users.get(own.head)?.name}
            size={32}
            decorative
          />
          <b className='truncate text-sm'>{users.get(own.head)?.name}</b>
        </span>
      ) : (
        <span className='flex items-center gap-2 text-sm font-semibold text-(--status-warning)'>
          <span className='grid size-8 place-items-center rounded-full border border-dashed border-current'>
            <PlusIcon aria-hidden className='size-4' />
          </span>
          {t(sub ? 'orgGrid.pickSubHead' : 'orgGrid.pickHead')}
        </span>
      )}
      {rest.length ? (
        <span className='flex gap-1'>
          {rest.slice(0, 4).map((id) => (
            <PersonAvatar
              key={id}
              id={id}
              name={users.get(id)?.name}
              size={32}
              decorative
              className='size-7'
            />
          ))}
        </span>
      ) : null}
    </button>
  );
}

/** One row of siblings under a line; each with its own branch below it. */
function Branch({
  units,
  onPick,
  root = false,
}: {
  readonly units: readonly GridUnit[];
  readonly onPick: (unitId: string) => void;
  readonly root?: boolean;
}): ReactElement {
  const { grid } = useOrgScreen();
  return (
    <ul
      className={cn(
        'flex items-start justify-center-safe',
        root && 'flex-wrap gap-y-5',
      )}
    >
      {units.map((unit, index) => {
        const children = unitsUnder(grid.units, unit.id);
        return (
          <li
            key={unit.id}
            className={cn(
              'relative flex flex-col items-center px-2.5',
              !root && 'pt-6',
            )}
          >
            {root ? null : (
              <>
                {/* The bar across the siblings, then the drop to this one. */}
                {units.length > 1 ? (
                  <span
                    aria-hidden
                    className={cn(
                      'absolute top-0 h-px bg-border',
                      index === 0
                        ? 'right-0 left-1/2'
                        : index === units.length - 1
                          ? 'right-1/2 left-0'
                          : 'right-0 left-0',
                    )}
                  />
                ) : null}
                <span
                  aria-hidden
                  className='absolute top-0 left-1/2 h-6 w-px bg-border'
                />
              </>
            )}
            <Node unit={unit} onPick={onPick} />
            {children.length ? (
              <>
                <span aria-hidden className='h-6 w-px bg-border' />
                <Branch units={children} onPick={onPick} />
              </>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function Diagram({
  onPick,
}: {
  readonly onPick: (unitId: string) => void;
}): ReactElement {
  const { grid } = useOrgScreen();
  const box = useRef<HTMLDivElement>(null);
  // A chart wider than the screen opens on its middle, where the top unit stands.
  const shape = grid.units.map((unit) => unit.parentId ?? '').join();
  useLayoutEffect(() => {
    const node = box.current;
    if (node) node.scrollLeft = (node.scrollWidth - node.clientWidth) / 2;
  }, [shape]);
  return (
    <div
      ref={box}
      className='overflow-x-auto py-4 print:overflow-visible'
    >
      <div className='w-full'>
        <Branch units={unitsUnder(grid.units, null)} onPick={onPick} root />
      </div>
    </div>
  );
}
