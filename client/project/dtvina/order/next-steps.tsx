import { useTranslation } from '@nocobase/i18n/client';
import { ArrowRight } from 'lucide-react';
import { lazy, Suspense, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import type { RecordPageContextValue } from '#components/record-page/context';
import { PendingButton } from '#components/pending-button';
import { Button } from '#components/ui/button';
import { dayText } from '#lib/day-text';

import { formatAmount, textOf } from '../../../pages/catalogs/form-model.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { useMoneyStep, useOwed } from '../cash/use-money-step.js';
import { BeyondNote } from '../plan/beyond-note.js';
import { WorksOfLine } from '../plan/works-line.js';
import { ISSUE_KEY } from '../slip-paths.js';
import { AwaitedButtons } from './awaited.js';
import {
  DEPARTMENT,
  groupsOf,
  paperPath,
  sentencesOf,
  shipPath,
  toMakeOf,
  type Department,
  type NextLine,
  type OrderNext,
  type StepGroup,
} from './model.js';
import { MaterialsShort } from './materials-short.js';
import { useOrderNext } from './use-order-next.js';
import { useRequest } from './use-request.js';

const WorkOrderBox = lazy(() =>
  import('../../../pages/manufacturing/from-order/make-box.js').then((m) => ({
    default: m.WorkOrderMakeBox,
  })),
);

const BUTTON = 'pointer-coarse:min-h-11 @max-xl/record:w-full';

/** Said in place of the button to a person who may not do the step. */
function DoneBy({ who }: { readonly who: Department }): ReactElement {
  const { t } = useTranslation();
  return (
    <span className='text-13 text-muted-foreground'>
      {t('dtvOrder.next.doneBy', {
        department: t(`dtvOrder.next.departments.${who}`),
      })}
    </span>
  );
}

function Steps({
  id,
  next,
}: {
  readonly id: string;
  readonly next: OrderNext;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const figure = (value: number): string =>
    formatAmount(String(value), i18n.language);
  const canShip = useDocumentCan(ISSUE_KEY, 'create').can;
  const canMake = useDocumentCan('workOrder', 'create').can;
  const canBuy = useDocumentCan('materialRequest', 'create').can;
  const request = useRequest(`dtv/orders/${encodeURIComponent(id)}`);
  const [making, setMaking] = useState(false);
  const groups = groupsOf(next.lines);
  const only = next.lines.length === 1;

  const link = (to: string, label: string, quiet = false): ReactElement => (
    <Button
      size='sm'
      variant={quiet ? 'outline' : 'default'}
      className={BUTTON}
      nativeButton={false}
      render={<Link to={to} />}
    >
      {label}
    </Button>
  );
  const mayBeMade = (lines: readonly NextLine[]): boolean =>
    lines.some((line) => toMakeOf(line) > 0);
  const buttonOf = ({ action, lines }: StepGroup): ReactElement | null => {
    if (action === 'make' && !mayBeMade(lines)) return null;
    if (action === 'openBuy')
      return (
        <AwaitedButtons papers={lines.flatMap(({ paper }) => paper ?? [])} />
      );
    const paper = paperPath(lines[0]?.paper ?? null);
    const allowed: Readonly<Record<typeof action, boolean>> = {
      ship: canShip,
      make: canMake,
      openWork: Boolean(paper),
      buy: canBuy,
    };
    if (!allowed[action]) return <DoneBy who={DEPARTMENT[action]} />;
    switch (action) {
      case 'ship':
        return link(
          shipPath(id, groups.length > 1 ? lines : undefined),
          t('dtvOrder.ship'),
        );
      case 'make':
        return (
          <Button
            type='button'
            size='sm'
            className={BUTTON}
            onClick={() => setMaking(true)}
          >
            {t('dtvOrder.make')}
          </Button>
        );
      case 'buy':
        return (
          <PendingButton
            type='button'
            size='sm'
            className={BUTTON}
            busy={request.busy}
            onClick={() => void request.ask({ kind: 'goods' })}
          >
            {lines.length === 1
              ? t('dtvOrder.buy', {
                  qty: figure(lines[0]?.uncovered ?? 0),
                  uom: lines[0]?.uom.toLocaleLowerCase() ?? '',
                })
              : t('dtvOrder.buyAll')}
          </PendingButton>
        );
      default:
        return link(paper ?? '', t('dtvOrder.openWork'));
    }
  };
  /** What is there of goods that are short can leave ahead of the rest. */
  const earlyOf = (lines: readonly NextLine[]): ReactElement | null => {
    const ready = lines.filter((line) => line.missing > 0 && line.ready > 0);
    if (!ready.length || !canShip) return null;
    return link(
      shipPath(id, ready),
      ready.length === 1
        ? t('dtvOrder.shipEarly', {
            qty: figure(ready[0].ready),
            uom: ready[0].uom.toLocaleLowerCase(),
          })
        : t('dtvOrder.shipEarlyAll'),
      true,
    );
  };
  /** Enough for this order, and not for all that need it: buying or making more is offered beside the way out. */
  const moreOf = ({ action, lines }: StepGroup): ReactElement | null => {
    const open =
      action === 'ship' ? lines.filter((line) => line.uncovered > 0) : [];
    const bought = open.filter((line) => line.bought);
    return (
      <>
        {bought.length && canBuy ? (
          <PendingButton
            type='button'
            size='sm'
            variant='outline'
            className={BUTTON}
            busy={request.busy}
            onClick={() => void request.ask({ kind: 'goods' })}
          >
            {bought.length === 1
              ? t('dtvOrder.short.moreOne', {
                  qty: figure(bought[0].uncovered),
                  uom: bought[0].uom.toLocaleLowerCase(),
                })
              : t('dtvOrder.short.moreMany', { count: bought.length })}
          </PendingButton>
        ) : null}
        {canMake && mayBeMade(open.filter((line) => !line.bought)) ? (
          <Button
            type='button'
            size='sm'
            variant='outline'
            className={BUTTON}
            onClick={() => setMaking(true)}
          >
            {t('dtvOrder.make')}
          </Button>
        ) : null}
      </>
    );
  };
  return (
    <>
      {groups.map((group) => (
        <li
          key={group.key}
          data-step={group.action}
          className='flex flex-wrap items-center gap-x-4 gap-y-2 py-2.5 first:pt-0 last:pb-0'
        >
          <div className='grid min-w-0 flex-1 basis-72 gap-1.5'>
            {group.lines.map((line) => (
              <p key={line.lineId} className='text-sm text-pretty break-words'>
                {only ? null : <b>{line.itemName}: </b>}
                {sentencesOf(
                  { ...line, uom: line.uom.toLocaleLowerCase() },
                  t,
                  figure,
                  dayText,
                ).join(' ')}
                <WorksOfLine works={line.works} />
                {line.beyond ? (
                  <BeyondNote
                    beyond={line.beyond}
                    itemId={line.itemId}
                    uom={line.uom}
                  />
                ) : null}
              </p>
            ))}
          </div>
          <div className='flex flex-wrap items-center gap-2 @max-xl/record:w-full'>
            {earlyOf(group.lines)}
            {moreOf(group)}
            {buttonOf(group)}
          </div>
          {group.action === 'make' && mayBeMade(group.lines) ? (
            <MaterialsShort
              materials={next.materials}
              enough={t('dtvOrder.short.enoughToMake')}
              of={`dtv/orders/${encodeURIComponent(id)}`}
              ask={{
                kind: 'materials',
                lines: group.lines.map((line) => line.lineId),
              }}
            />
          ) : null}
        </li>
      ))}
      {making ? (
        <Suspense fallback={null}>
          <WorkOrderBox orderId={id} onClose={() => setMaking(false)} />
        </Suspense>
      ) : null}
    </>
  );
}

/** All delivered: what is left is the money, or nothing. */
function Settled({
  id,
  status,
  next,
}: {
  readonly id: string;
  readonly status: unknown;
  readonly next: OrderNext;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const owes = next.step === 'collect';
  const owed = useOwed(owes ? 'salesOrder' : '', id, status);
  const [collect] = useMoneyStep(owed);
  return (
    <li className='flex flex-wrap items-center gap-x-4 gap-y-2'>
      <p className='min-w-0 flex-1 basis-72 text-sm text-pretty break-words'>
        {!owes
          ? t('dtvOrder.next.done')
          : next.owed === undefined
            ? t('dtvOrder.next.owes')
            : t('dtvOrder.next.owed', {
                amount: formatAmount(String(next.owed), i18n.language),
              })}
      </p>
      {!owes ? null : collect ? (
        <Button
          type='button'
          size='sm'
          className={BUTTON}
          onClick={collect.onSelect}
        >
          {collect.label}
        </Button>
      ) : (
        <DoneBy who='accounting' />
      )}
    </li>
  );
}

/**
 * "Việc tiếp theo" over a confirmed sales order (`client/pages/sales/selling/selling-view.tsx`): for each line how much is there,
 * how much is missing, and the one thing to do about it, or who does it.
 */
export function OrderNextSteps({
  kind,
  page,
}: {
  readonly kind: string;
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { t } = useTranslation();
  const { id, status } = page.bundle.record;
  const orderId = textOf(id);
  const { next } = useOrderNext(
    kind === 'order' ? 'salesOrder' : '',
    orderId,
    status,
  );
  if (!next || next.step === 'none') return null;
  return (
    <section
      data-slot='dtv-order-next'
      aria-labelledby='dtv-order-next'
      className='rounded-xl border border-primary/25 bg-primary/5 px-4 py-3'
    >
      <h3
        id='dtv-order-next'
        className='mb-2 flex items-center gap-1.5 text-13 font-semibold text-primary'
      >
        <ArrowRight aria-hidden className='size-4' />
        {t('dtvOrder.next.title')}
      </h3>
      <ul className='divide-y divide-primary/15'>
        {next.step === 'lines' ? (
          <Steps id={orderId} next={next} />
        ) : (
          <Settled id={orderId} status={status} next={next} />
        )}
      </ul>
    </section>
  );
}
