import { useTranslation } from '@nocobase/i18n/client';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { PendingButton } from '#components/pending-button';
import { dayText } from '#lib/day-text';

import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  awaitedOf,
  missingOf,
  missingWords,
  paperPath,
  type MaterialNeed,
  type NextPaper,
} from './model.js';
import { useRequest } from './use-request.js';

type Ask = Parameters<ReturnType<typeof useRequest>['ask']>[0];

/** "YCVT-2026-00004 (nháp), cần hàng ngày 08/01/2027". */
function PaperName({ paper }: { readonly paper: NextPaper }): ReactElement {
  const { t } = useTranslation();
  const to = paperPath(paper);
  const name = paper.number ?? t(`dtvOrder.short.papers.${paper.type}`);
  return (
    <>
      {to ? (
        <Link
          to={to}
          className='font-semibold text-primary underline-offset-4 hover:underline'
        >
          {name}
        </Link>
      ) : (
        name
      )}
      {paper.status
        ? ` (${t(`dtvOrder.requestStates.${paper.status}`, { defaultValue: paper.status })})`
        : ''}
      {paper.date ? t('dtvOrder.next.due', { date: dayText(paper.date) }) : ''}
    </>
  );
}

/**
 * What is missing to make something, said at once and in red: which material, how much and why, with the button that asks for
 * exactly that. What was asked for already is named with its paper, and asked for no more.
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
  if (!missing.length && !awaited.length)
    return enough && materials.length ? (
      <p className='flex w-full items-center gap-1.5 text-sm text-tone-green-foreground'>
        <CircleCheck aria-hidden className='size-4 shrink-0' />
        {enough}
      </p>
    ) : null;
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
        <ul className='grid gap-0.5'>
          {awaited.map((row) => (
            <li key={row.itemId} className='break-words'>
              {t('dtvOrder.short.awaited', {
                item: row.itemName,
                qty: figure(row.short),
                uom: row.uom.toLocaleLowerCase(),
              })}{' '}
              {row.papers.map((paper, index) => (
                <span key={`${paper.type}-${paper.id ?? index}`}>
                  {index ? '; ' : ''}
                  <PaperName paper={paper} />
                </span>
              ))}
              .
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
