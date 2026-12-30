import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement } from 'react';
import { Link } from 'react-router';

import { Button } from '#components/ui/button';

import { formatAmount } from '../../../pages/catalogs/form-model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { RECEIPT_KEY } from '../slip-paths.js';
import {
  awaitedWords,
  paperPath,
  paperWords,
  receiptPath,
  type MaterialNeed,
  type NextPaper,
} from './model.js';

/** Stands for the paper in a sentence until its link is put there. */
const HERE = '§';

/** "Đang về 40 theo DMH-2026-00007, hẹn 30/12/2026, trễ 2 ngày." with the number a link where the person may open it. */
export function PaperLine({
  paper,
}: {
  readonly paper: NextPaper;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const to = paperPath(paper);
  const name = paper.number ?? t(`dtvOrder.short.papers.${paper.type}`);
  const [before, after = ''] = paperWords(paper, HERE, t, (value) =>
    formatAmount(String(value), i18n.language),
  ).split(HERE);
  return (
    <>
      {before}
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
      {after}
    </>
  );
}

/** "Chờ hàng về" of one material: how much is there, what brings the rest and when, and that nothing more has to be bought. */
export function AwaitedLine({
  row,
}: {
  readonly row: MaterialNeed;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const { have, then } = awaitedWords(row, t, (value) =>
    formatAmount(String(value), i18n.language),
  );
  return (
    <>
      {have}{' '}
      {row.papers.map((paper, index) => (
        <span key={`${paper.type}-${paper.id ?? index}`}>
          <PaperLine paper={paper} />{' '}
        </span>
      ))}
      {then}
    </>
  );
}

/** One button for each purchase that brings something: to take the goods in for who writes that slip, else to open the paper. */
export function AwaitedButtons({
  papers,
}: {
  readonly papers: readonly NextPaper[];
}): ReactElement | null {
  const { t } = useTranslation();
  const mayReceive = useDocumentCan(RECEIPT_KEY, 'create').can;
  const all = new Map(
    papers
      .filter(({ type }) => type !== 'workOrder')
      .map((paper) => [`${paper.type}:${paper.id}`, paper]),
  );
  if (!all.size) return null;
  const open = [...all.values()].filter(({ id }) => id !== null);
  if (!open.length)
    return (
      <span className='text-13 text-muted-foreground'>
        {t('dtvOrder.next.doneBy', {
          department: t(
            `dtvOrder.next.departments.${
              papers.some(({ type }) => type === 'purchaseOrder')
                ? 'stock'
                : 'buying'
            }`,
          ),
        })}
      </span>
    );
  return (
    <div className='flex flex-wrap gap-2 @max-xl/record:w-full'>
      {open.map((paper) => {
        const receive = mayReceive && paper.type === 'purchaseOrder';
        const label = t(
          receive
            ? 'dtvOrder.receive'
            : paper.type === 'purchaseOrder'
              ? 'dtvOrder.openPurchase'
              : 'dtvOrder.openRequest',
        );
        return (
          <Button
            key={paper.id}
            size='sm'
            className='pointer-coarse:min-h-11 @max-xl/record:w-full'
            nativeButton={false}
            render={
              <Link
                to={(receive ? receiptPath(paper) : paperPath(paper)) ?? ''}
              />
            }
          >
            {/* Two of them say which is which. */}
            {open.length > 1 && paper.number
              ? `${label} ${paper.number}`
              : label}
          </Button>
        );
      })}
    </div>
  );
}
