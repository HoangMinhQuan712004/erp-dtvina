import { useTranslation } from '@nocobase/i18n/client';
import { CircleCheck, TriangleAlert, Truck } from 'lucide-react';
import type { ReactElement } from 'react';

import { PendingButton } from '#components/pending-button';

import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { AwaitedButtons, AwaitedLine } from './awaited.js';
import {
  awaitedOf,
  missingOf,
  missingWords,
  sharedOf,
  sharedWords,
  type MaterialNeed,
} from './model.js';
import { useRequest } from './use-request.js';

type Ask = Parameters<ReturnType<typeof useRequest>['ask']>[0];

/**
 * What is missing to make something, said at once and in red: which material, how much and why, with the button that asks for
 * exactly that. What is on its way stands apart as "Chờ hàng về", with its paper and its day: it is not there, and not to be bought.
 */
export function MaterialsShort({
  materials,
  enough,
  of,
  ask,
}: {
  readonly materials: readonly MaterialNeed[];
  /** Said when nothing is short; left out, nothing is drawn then. */
  readonly enough?: string;
  /** Whose request it would be (`useRequest`). */
  readonly of: string;
  readonly ask: Ask;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const canBuy = useDocumentCan('materialRequest', 'create').can;
  const request = useRequest(of);
  const figure = (value: number): string =>
    formatAmount(String(value), i18n.language);
  const missing = missingOf(materials);
  const awaited = awaitedOf(materials);
  const shared = sharedOf(materials);
  // Enough for this one and not for all: more may be bought, but it is not what the person has to do.
  const more = missing.length ? [] : shared.filter((row) => row.missing > 0);
  const alsoNeeded = shared.length ? (
    <div
      data-slot='dtv-materials-shared'
      className='flex w-full flex-wrap items-start gap-x-4 gap-y-2 text-sm'
    >
      <ul className='grid min-w-0 flex-1 basis-72 gap-0.5'>
        {shared.map((row) => (
          <li key={row.itemId} className='break-words'>
            {sharedWords(row, t, figure)}
          </li>
        ))}
      </ul>
      {more.length && canBuy ? (
        <PendingButton
          type='button'
          size='sm'
          variant='outline'
          className='pointer-coarse:min-h-11 @max-xl/record:w-full'
          busy={request.busy}
          onClick={() => void request.ask(ask)}
        >
          {more.length > 1
            ? t('dtvOrder.short.moreMany', { count: more.length })
            : t('dtvOrder.short.moreOne', {
                qty: figure(more[0].missing),
                uom: more[0].uom.toLocaleLowerCase(),
              })}
        </PendingButton>
      ) : null}
    </div>
  ) : null;
  const plenty = !missing.length && !awaited.length;
  if (plenty && !alsoNeeded)
    return enough && materials.length ? (
      <p className='flex w-full items-center gap-1.5 text-sm text-tone-green-foreground'>
        <CircleCheck aria-hidden className='size-4 shrink-0' />
        {enough}
      </p>
    ) : null;
  if (plenty) return alsoNeeded;
  return (
    <div
      role={missing.length ? 'alert' : 'status'}
      data-slot='dtv-materials-short'
      className={`grid w-full gap-2 rounded-lg border px-3 py-2.5 text-sm ${
        missing.length
          ? 'border-destructive/30 bg-destructive/5'
          : 'border-(--status-warning)/30 bg-(--status-warning-background)'
      }`}
    >
      {missing.length ? (
        <div className='flex flex-wrap items-start gap-x-4 gap-y-2'>
          <div className='min-w-0 flex-1 basis-72 text-destructive'>
            <b className='flex items-center gap-1.5'>
              <TriangleAlert aria-hidden className='size-4 shrink-0' />
              {t('dtvOrder.short.title', { count: missing.length })}
            </b>
            <ul className='mt-1 grid gap-0.5'>
              {missing.map((row) => (
                <li key={row.itemId} className='break-words'>
                  {missingWords(row, t, figure)}
                </li>
              ))}
            </ul>
          </div>
          {canBuy ? (
            <PendingButton
              type='button'
              size='sm'
              className='pointer-coarse:min-h-11 @max-xl/record:w-full'
              busy={request.busy}
              onClick={() => void request.ask(ask)}
            >
              {t(
                missing.length > 1
                  ? 'dtvOrder.short.buyMany'
                  : 'dtvOrder.short.buyOne',
                { count: missing.length },
              )}
            </PendingButton>
          ) : (
            <span className='text-13 text-muted-foreground'>
              {t('dtvOrder.next.doneBy', {
                department: t('dtvOrder.next.departments.buying'),
              })}
            </span>
          )}
        </div>
      ) : null}
      {awaited.length ? (
        <div className='flex flex-wrap items-start gap-x-4 gap-y-2'>
          <div className='min-w-0 flex-1 basis-72'>
            <b className='flex items-center gap-1.5'>
              <Truck aria-hidden className='size-4 shrink-0' />
              {t('dtvOrder.short.waitsTitle')}
            </b>
            <ul className='mt-1 grid gap-0.5'>
              {awaited.map((row) => (
                <li key={row.itemId} className='break-words'>
                  <AwaitedLine row={row} />
                </li>
              ))}
            </ul>
          </div>
          <AwaitedButtons papers={awaited.flatMap(({ papers }) => papers)} />
        </div>
      ) : null}
      {alsoNeeded}
    </div>
  );
}
