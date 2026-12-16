import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';
import { cn } from 'cn';

import type { ModuleKey } from '#lib/module-map';

import { moduleOf } from './menu.js';
import { ProcessDiagram } from './process-diagram.js';
import { useProcess } from './use-process.js';

/**
 * The body of every subsystem's overview (owner 2026-12-11, direction B): the flows as cards, and beside them what needs
 * attention and what changed last. No page list, no reports, no create buttons, no figure tiles.
 *
 * The document order is the phone's: attention, flows, changes. Where the page is wider the flows come first; from
 * 920px they take the left column and the other two stand in a 340px column at the right. `attention` and `recent` are
 * grid items themselves and may render nothing.
 */
export function Overview({
  module,
  attention,
  recent,
  afterFirstCard,
}: {
  readonly module: ModuleKey;
  readonly attention?: ReactNode;
  readonly recent?: ReactNode;
  /** A card of the module's own that stands between the first flow card and the next one, in the left column (Kho: "Giá trị tồn kho"). */
  readonly afterFirstCard?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const lanes = useProcess(module);
  return (
    <div className='@container min-w-0'>
      <div
        data-slot='module-home'
        className={cn(
          'grid min-w-0 grid-cols-1 gap-4 sm:gap-5 @[600px]:grid-cols-2',
          // A single block beside nothing takes the whole row.
          lanes.length
            ? '@[600px]:@max-[920px]:[&:not(:has(>[data-slot=module-home-attention]))>[data-slot=catalog-home-recent]]:col-span-2 @[920px]:grid-cols-[minmax(0,1fr)_340px] @[920px]:grid-rows-[auto_1fr] @[920px]:items-start @[920px]:[&>[data-slot=catalog-home-recent]]:col-start-2 @[920px]:[&>[data-slot=module-home-attention]]:col-start-2'
            : '@[600px]:[&:not(:has(>[data-slot=module-home-attention]))>[data-slot=catalog-home-recent]]:col-span-2',
        )}
      >
        {attention}
        {lanes.length ? (
          <section
            aria-label={t('moduleMap.process.title')}
            data-slot='module-home-process'
            className='flex min-w-0 flex-col gap-4 sm:gap-5 @[600px]:order-first @[600px]:col-span-2 @[920px]:col-span-1 @[920px]:col-start-1 @[920px]:row-span-2 @[920px]:row-start-1'
          >
            <ProcessDiagram
              lanes={lanes}
              tone={moduleOf(module).tone}
              afterFirst={afterFirstCard}
            />
          </section>
        ) : null}
        {recent}
      </div>
    </div>
  );
}
