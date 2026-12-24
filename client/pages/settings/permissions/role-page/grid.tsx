/** "Làm được gì": four levels by seven columns; a step pressed is the level taken (mock `mo-vt-2-mo`). */
import { useState, type ReactElement } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { cn } from 'cn';

import { IconTile } from '#components/icon-tile';
import { useMediaQuery } from '#components/list-detail/layout';
import { Button } from '#components/ui/button';

import { LEVELS, type Column, type Level } from './model.js';
import { COLUMN_LOOK, useWord } from './look.js';
import { Card } from './parts.js';

const STEPS = [...LEVELS].reverse();

export function LevelGrid({
  columns,
  levelOf,
  ownOf,
  changedOf,
  open,
  readOnly,
  onPick,
  onOpen,
  children,
}: {
  readonly columns: readonly Column[];
  readonly levelOf: (column: Column) => Level;
  /** How many rows of the column are not what its level gives. */
  readonly ownOf: (column: Column) => number;
  readonly changedOf: (column: Column) => boolean;
  readonly open: Column | null;
  readonly readOnly: boolean;
  readonly onPick: (column: Column, level: Level) => void;
  readonly onOpen: (column: Column) => void;
  /** "Từng loại" of the column opened. */
  readonly children?: ReactElement | null;
}): ReactElement {
  const word = useWord();
  // On a phone a header names its column in a box under the grid; "Từng loại" opens from there.
  const wide = useMediaQuery('(min-width: 768px)');
  const [focus, setFocus] = useState<Column | null>(null);
  const focused =
    focus ?? columns.find((column) => levelOf(column) !== 'none') ?? columns[0];
  const columnsStyle = {
    gridTemplateColumns: `var(--role-grid-head) repeat(${columns.length}, minmax(0, 1fr))`,
  };
  return (
    <Card title={word('can')} hint={
        readOnly ? undefined : (
          <span className='max-sm:hidden'>{word('canHint')}</span>
        )
      }>
      <div className='[--role-grid-head:0px] md:[--role-grid-head:11rem]'>
        <div className='grid gap-1 md:gap-1.5' style={columnsStyle}>
          <span />
          {columns.map((column) => {
            const look = COLUMN_LOOK[column];
            return (
              <button
                key={column}
                type='button'
                aria-expanded={open === column}
                onClick={() => (wide ? onOpen(column) : setFocus(column))}
                className='grid min-w-0 justify-items-center gap-1 rounded-lg py-1 lg:flex lg:items-center lg:justify-center lg:gap-2'
              >
                <IconTile icon={look.icon} tone={look.tone} size={wide ? 24 : 32} />
                <span
                  className={cn(
                    'flex max-w-full items-center gap-0.5 text-12 font-semibold md:text-14',
                    look.text,
                  )}
                >
                  <span className='truncate lg:hidden'>
                    {word(`short.${column}`)}
                  </span>
                  <span className='hidden truncate lg:inline'>
                    {word(`column.${column}`)}
                  </span>
                  <ChevronDown
                    aria-hidden
                    className={cn(
                      'hidden size-4 shrink-0 lg:block',
                      open === column && 'rotate-180',
                    )}
                  />
                </span>
              </button>
            );
          })}
          {STEPS.map((step) => (
            <div key={step} className='contents'>
              <span className='hidden content-center md:grid'>
                <span className='text-14 leading-tight font-semibold'>
                  {word(`level.${step}`)}
                </span>
                <span className='text-12 leading-tight text-muted-foreground'>
                  {word(`levelHint.${step}`)}
                </span>
              </span>
              {/* On a phone the step column takes no width; its empty cell keeps the grid's order. */}
              <span className='md:hidden' />
              {columns.map((column) => {
                const level = levelOf(column);
                const own = ownOf(column);
                const at = level === step;
                const under =
                  LEVELS.indexOf(step) < LEVELS.indexOf(level) &&
                  step !== 'none';
                const look = COLUMN_LOOK[column];
                return (
                  <button
                    key={column}
                    type='button'
                    disabled={readOnly}
                    aria-pressed={at}
                    aria-label={`${word(`column.${column}`)}: ${word(`level.${step}`)}`}
                    onClick={() => onPick(column, step)}
                    className={cn(
                      'flex h-11 min-w-0 items-center justify-center gap-1 rounded-lg text-13 font-semibold md:h-10',
                      at
                        ? step === 'none'
                          ? 'bg-border text-muted-foreground'
                          : look.solid
                        : under
                          ? look.soft
                          : 'bg-muted',
                      at && changedOf(column) && 'ring-2 ring-warning',
                    )}
                  >
                    {at && step === 'none' && !own ? (
                      <>
                        <X aria-hidden className='size-4 md:hidden' />
                        <span className='hidden md:inline'>
                          {word('level.none')}
                        </span>
                      </>
                    ) : at ? (
                      <>
                        <Check aria-hidden className='size-4 shrink-0' />
                        <span className='hidden text-center leading-tight lg:inline'>
                          {own
                            ? word('own', {
                                level: word(`level.${step}`),
                                count: own,
                              })
                            : word(`level.${step}`)}
                        </span>
                      </>
                    ) : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      {!wide && focused ? (
        <div
          className={cn(
            'grid justify-items-start gap-1 rounded-lg p-3',
            COLUMN_LOOK[focused].soft,
          )}
        >
          <span
            className={cn('text-14 font-semibold', COLUMN_LOOK[focused].text)}
          >
            {word(`column.${focused}`)}: {word(`level.${levelOf(focused)}`)}
          </span>
          <span className='text-13 first-letter:uppercase'>
            {word(`levelHint.${levelOf(focused)}`)}
          </span>
          <Button
            variant='link'
            className='min-h-11 px-0 font-semibold'
            onClick={() => onOpen(focused)}
          >
            {word('typesOf', { column: word(`column.${focused}`) })}
          </Button>
        </div>
      ) : null}
      {children}
    </Card>
  );
}
