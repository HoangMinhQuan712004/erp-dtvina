/**
 * "Chưa có phòng": the people in no unit, on the right when that line of the tree is chosen (mocks `tc-1` …). A person
 * is dragged onto a line of the tree, or given a unit here; either waits in the bar like every other change.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowLeftIcon, GripVerticalIcon, UserRoundXIcon } from 'lucide-react';
import { useMemo, type ReactElement } from 'react';
import { cn } from 'cn';

import { PersonAvatar } from '#components/person-avatar';
import { Button } from '#components/ui/button';

import { fold, unitsUnder } from './data.js';
import { useOrgScreen } from './model.js';
import { personDrag } from './drag.js';
import { Pick } from './pick.js';
import { useUnitOptions } from './unit-options.js';

export function NoUnitPane({
  onBack,
}: {
  /** A phone: the way back to the list. */
  readonly onBack?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const { grid, draft, users, push, search } = useOrgScreen();
  const unitOptions = useUnitOptions();
  const needle = fold(search.trim());
  const free = useMemo(() => {
    const inUnits = new Set(
      [...draft.units.values()].flatMap((unit) => [...unit.members]),
    );
    return [...users.values()]
      .filter(
        (user) =>
          !user.disabled &&
          !inUnits.has(user.id) &&
          (!needle || fold(`${user.name} ${user.email}`).includes(needle)),
      )
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  }, [draft, users, needle]);
  const options = unitOptions(
    // Every unit, the tree's way: the top ones first, each followed by those below it.
    (() => {
      const out: typeof grid.units[number][] = [];
      const walk = (parent: string | null) => {
        for (const unit of unitsUnder(grid.units, parent)) {
          out.push(unit);
          walk(unit.id);
        }
      };
      walk(null);
      return out;
    })(),
  );
  const edit = grid.can.edit;
  return (
    <section
      aria-label={t('orgGrid.noUnitTitle')}
      className={cn(
        'flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-card',
        !onBack && 'rounded-[14px] border',
      )}
    >
      <div className='flex shrink-0 items-center gap-3 px-4 pt-3.5 pb-2.5'>
        {onBack ? (
          <Button
            variant='ghost'
            size='icon'
            className='size-11'
            aria-label={t('orgGrid.back')}
            onClick={onBack}
          >
            <ArrowLeftIcon aria-hidden />
          </Button>
        ) : null}
        <span className='grid size-11 shrink-0 place-items-center rounded-lg bg-(--status-warning)/20 text-(--status-warning)'>
          <UserRoundXIcon aria-hidden className='size-[22px]' />
        </span>
        <h2 className='min-w-0 flex-1 text-xl font-semibold'>
          {t('orgGrid.noUnitTitle')}
          <small className='ml-2.5 text-[15px] font-normal text-muted-foreground'>
            {t('orgGrid.count', { count: free.length })}
          </small>
        </h2>
      </div>
      <p className='shrink-0 border-b px-4 pb-2.5 text-sm text-muted-foreground'>
        {t(edit ? 'orgGrid.noUnitPane.hint' : 'orgGrid.noUnitPane.hintRead')}
      </p>
      <div className='min-h-0 flex-1 overflow-y-auto overscroll-contain p-4'>
        {free.length ? (
          <ul className='overflow-hidden rounded-xl border bg-card'>
            {free.map((user) => (
              <li
                key={user.id}
                className='grid min-h-[53px] grid-cols-[14px_32px_minmax(0,1fr)_minmax(0,16rem)] items-center gap-2.5 border-t px-3 first:border-t-0 max-md:min-h-16 max-md:grid-cols-[32px_minmax(0,1fr)] max-md:py-2'
                {...personDrag(user.id, null, edit)}
              >
                <GripVerticalIcon
                  aria-hidden
                  className={cn(
                    'size-3.5 text-muted-foreground/50 max-md:hidden',
                    !edit && 'invisible',
                  )}
                />
                <PersonAvatar
                  id={user.id}
                  name={user.name}
                  size={32}
                  decorative
                  className='size-8'
                />
                <span className='flex min-w-0 flex-col leading-snug'>
                  <b className='truncate text-[15px] font-semibold'>
                    {user.name}
                  </b>
                  <span className='truncate text-[13px] text-muted-foreground'>
                    {user.email}
                  </span>
                </span>
                {edit ? (
                  <div className='max-md:col-span-2'>
                    <Pick
                      label={t('orgGrid.noUnitPane.pick', { name: user.name })}
                      value={null}
                      placeholder={t('orgGrid.pickUnit')}
                      options={options}
                      onPick={(to) =>
                        push({
                          kind: 'move',
                          userId: user.id,
                          from: null,
                          to,
                        })
                      }
                    />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className='text-sm text-muted-foreground'>
            {t('orgGrid.noUnitPane.none')}
          </p>
        )}
      </div>
    </section>
  );
}
