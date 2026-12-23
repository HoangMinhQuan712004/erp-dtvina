/**
 * The drawing of Kho (tq-cuoi-kho.png): goods in on the left, the store in the middle, goods out on the right, moves
 * and counts under it. The lines are bordered boxes; nothing is measured.
 */
import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { cn } from 'cn';

import { STOCK_ART, STORE_ART } from './art-stock.js';

interface Step {
  readonly key: string;
  readonly count: number;
  readonly late: number;
  readonly extra?: number;
}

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
  return (
    <>
      {steps.map((step) => {
        const hub = step.key === 'stockLevel';
        return (
          <button
            key={step.key}
            type='button'
            data-step={step.key}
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
              <span className='mb-name'>
                {t(`homeBoard.stock.${step.key}.name`)}
              </span>
              <span className='mb-count'>
                <b>{step.count}</b>
                {t(`homeBoard.stock.${step.key}.word`)}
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
      {(['in', 'out', 'move', 'count'] as const).map((side) => (
        <span key={side} aria-hidden className='mb-wires' data-side={side}>
          <i />
          <i />
          <i />
          <i />
        </span>
      ))}
    </>
  );
}
