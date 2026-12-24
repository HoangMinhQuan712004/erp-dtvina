/**
 * The drawing of Kho (tq-cuoi-kho.png): goods in on the left, the store in the middle, goods out on the right, moves
 * and counts under it. The lines are bordered boxes; nothing is measured.
 */
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type CSSProperties, type ReactElement } from 'react';
import { cn } from 'cn';

import { STOCK_ART, STORE_ART } from './art-stock.js';

interface Step {
  readonly key: string;
  readonly count: number;
  readonly late: number;
  readonly extra?: number;
}

/** On a phone the steps stand in three drawers (de-bai-tong-quan.md, mock tq-cuoi-dien-thoai-kho). */
const SIDES = {
  in: ['receive', 'finished', 'customerReturn'],
  store: ['stockLevel', 'transfer', 'count'],
  out: ['deliver', 'issue', 'supplierReturn'],
} as const;
type Side = keyof typeof SIDES;

const sideOf = (step: string): Side =>
  (Object.keys(SIDES) as Side[]).find((side) =>
    (SIDES[side] as readonly string[]).includes(step),
  ) ?? 'out';

export function StockMap({
  steps,
  open,
  pick,
}: {
  readonly steps: readonly Step[];
  readonly open: string;
  readonly pick: (step: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  // A phone card is a third of the screen: two steps have shorter words there (tq-cuoi-dien-thoai-kho).
  const phrase = (key: string, part: 'name' | 'word') => {
    const full = t(`homeBoard.stock.${key}.${part}`);
    const short = `short${part === 'name' ? 'Name' : 'Word'}`;
    if (key !== 'supplierReturn' && !(key === 'issue' && part === 'name'))
      return full;
    return (
      <>
        <span className='@max-[700px]/board:hidden'>{full}</span>
        <span className='@min-[700px]/board:hidden'>
          {t(`homeBoard.stock.${key}.${short}`)}
        </span>
      </>
    );
  };
  // The drawer of the step picked is open; pressing another one only changes the strip, not the rows under it.
  const [shown, setShown] = useState({ step: open, side: sideOf(open) });
  if (shown.step !== open) setShown({ step: open, side: sideOf(open) });
  // The cards there are on each side, in the order of the process.
  const present = (keys: readonly string[]): readonly string[] =>
    keys.filter((key) => steps.some((step) => step.key === key));
  const inward = present(SIDES.in);
  const outward = present(SIDES.out);
  const under = present(['transfer', 'count']);
  const hubbed = present(['stockLevel']).length > 0;
  /** Which of the rows a card takes: three cards fill them, one stands against the middle of the store. */
  const rowOf = (key: string): string | undefined => {
    const side = [inward, outward].find((keys) => keys.includes(key));
    if (!side) return undefined;
    return side.length === 1 ? 'only' : String(side.indexOf(key) * 2 + 1);
  };
  const sides = (Object.keys(SIDES) as Side[]).filter(
    (side) => present(SIDES[side]).length > 0,
  );
  const lateIn = (side: Side): number =>
    steps
      .filter((step) => sideOf(step.key) === side)
      .reduce((sum, step) => sum + step.late, 0);
  return (
    <>
      <div className='mb-sides' role='tablist'>
        {sides.map((side) => (
          <button
            key={side}
            type='button'
            role='tab'
            aria-selected={shown.side === side}
            onClick={() => setShown({ step: open, side })}
          >
            {t(`homeBoard.stock.sides.${side}`)}
            {shown.side !== side && lateIn(side) ? (
              <span className='bg-destructive/10 text-destructive'>
                {t('homeBoard.lateTag', { count: lateIn(side) })}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {steps.map((step) => {
        const hub = step.key === 'stockLevel';
        return (
          <button
            key={step.key}
            type='button'
            data-step={step.key}
            data-row={rowOf(step.key)}
            data-full={
              under.length === 1 && under[0] === step.key ? '' : undefined
            }
            // A phone shares its line among the cards there are.
            style={
              {
                '--mb-span': 6 / present(SIDES[sideOf(step.key)]).length,
              } as CSSProperties
            }
            data-away={sideOf(step.key) === shown.side ? undefined : ''}
            aria-pressed={open === step.key}
            className={cn(
              'mb-card',
              hub ? 'mb-hub' : 'mb-stock-step',
              open === 'late' && step.late > 0 && 'border-destructive',
            )}
            onClick={() => pick(step.key)}
          >
            <span className='mb-art'>
              {hub ? STORE_ART : STOCK_ART[step.key]}
            </span>
            <span className='mb-words'>
              <span className='mb-name'>{phrase(step.key, 'name')}</span>
              <span className='mb-count'>
                <b>{step.count}</b>
                {phrase(step.key, 'word')}
              </span>
              {hub ? (
                <span className='mb-count'>
                  <b>{step.extra ?? 0}</b>
                  {t('homeBoard.stock.expiring')}
                </span>
              ) : null}
            </span>
            {step.late ? (
              <span className='mb-late-tag bg-destructive/10 text-destructive'>
                {t('homeBoard.lateTag', { count: step.late })}
              </span>
            ) : null}
          </button>
        );
      })}
      {(hubbed
        ? ([
            ['in', inward.length],
            ['out', outward.length],
            ['move', under.includes('transfer') ? under.length : 0],
            ['count', under.includes('count') ? under.length : 0],
          ] as const)
        : []
      )
        .filter(([, count]) => count > 0)
        .map(([side, count]) => (
          <span
            key={side}
            aria-hidden
            className='mb-wires'
            data-side={side}
            data-count={count}
          >
            <i />
            <i />
            <i />
            <i />
          </span>
        ))}
    </>
  );
}
