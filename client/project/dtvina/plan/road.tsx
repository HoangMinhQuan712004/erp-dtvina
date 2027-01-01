import { cn } from 'cn';
import { Check, Lock } from 'lucide-react';
import {
  lazy,
  Suspense,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router';

import type { RecordPageContextValue } from '#components/record-page/context';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { textOf } from '../../../pages/catalogs/form-model.js';
import {
  ENTRY_KEY,
  newPaperPath,
  TRANSFER_KEY,
} from '../../../pages/manufacturing/paper/model.js';
import { isMultiRecord } from '../../../pages/manufacturing/work-order/multi-model.js';
import type { WorkOrderOverview } from '../../../pages/manufacturing/work-order/overview.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import { shipPath } from '../order/model.js';
import { SCOPES } from '../order/use-order-next.js';
import { useOutputStep } from '../output/use-output-step.js';
import { useInspectionStep } from '../quality/use-inspection-step.js';
import { ISSUE_KEY } from '../slip-paths.js';
import { usePaperDrafts } from '../work-order/use-paper-drafts.js';
import { planHref } from './model.js';
import { NextDetails } from './next-details.js';
import { PaperLink } from './refs.js';
import {
  leading,
  roadPath,
  saidInBox,
  STEP_DEPARTMENT,
  stepPaperPath,
  type Road,
  type StepKey,
  type WorkStep,
} from './road-model.js';
import { usePlanWords } from './words.js';

const ReceiveSheet = lazy(() =>
  import('../../../pages/manufacturing/work-order/multi-sheets.js').then(
    (m) => ({ default: m.ReceiveSheet }),
  ),
);

/** Nothing is planned or inspected any more. */
const OVER: ReadonlySet<string> = new Set(['completed', 'closed', 'cancelled']);

/** How many papers a step names before it says how many more there are. */
const NAMED = 3;

const STATE = {
  done: {
    box: 'border-(--status-success)/30 bg-(--status-success-background)',
    mark: 'border-transparent bg-(--status-success) text-background',
  },
  doing: {
    box: 'border-primary/40 bg-primary/5',
    mark: 'border-transparent bg-primary text-primary-foreground',
  },
  blocked: {
    box: 'border-destructive/40 bg-destructive/5',
    mark: 'border-transparent bg-destructive text-background',
  },
  waiting: { box: 'bg-card', mark: 'text-muted-foreground' },
} as const;

interface Action {
  readonly label: string;
  readonly onSelect: () => void;
}

/** What may be done at each step now, by the person and by the order; the rules are those of the parts themselves. */
function useActions(
  page: RecordPageContextValue,
  road: Road | undefined,
): {
  readonly actions: Readonly<Partial<Record<StepKey, readonly Action[]>>>;
  readonly holders: Readonly<Partial<Record<StepKey, string>>>;
  readonly dialogs: ReactNode;
} {
  const { t, words } = usePlanWords();
  const navigate = useNavigate();
  const { record } = page.bundle;
  const orderId = textOf(record.id);
  const [receiving, setReceiving] = useState(false);
  const output = useOutputStep();
  const inspection = useInspectionStep(orderId);
  const mayIssue = useDocumentCan(TRANSFER_KEY, 'create').can;
  const mayReceive = useDocumentCan(ENTRY_KEY, 'create').can;
  const mayShip = useDocumentCan(ISSUE_KEY, 'create').can;
  const [issueDraft] = usePaperDrafts(TRANSFER_KEY, orderId).drafts;
  const [entryDraft] = usePaperDrafts(ENTRY_KEY, orderId).drafts;
  // Who was given the paper, when that is somebody else; the core's own read of the page.
  const work = useListData<{ data: WorkOrderOverview }>(
    `manufacturing/workOrders/${encodeURIComponent(orderId)}/overview`,
  ).data?.data.work;
  const stateOf = (key: StepKey) =>
    road?.steps.find((step) => step.key === key)?.state;
  const open = ['approved', 'active'].includes(road?.status ?? '');
  const go = (label: string, to: string): Action => ({
    label,
    onSelect: () => void navigate(to),
  });
  const multi = isMultiRecord(record);
  const actions: Partial<Record<StepKey, readonly Action[]>> = {
    release:
      stateOf('release') === 'doing'
        ? [go(words('road.openPlan'), planHref(orderId))]
        : [],
    materials:
      open &&
      mayIssue &&
      work?.transfer?.may !== false &&
      stateOf('materials') !== 'done'
        ? [
            // The draft already there, not a second one.
            go(
              issueDraft
                ? words('road.openDraft', { number: issueDraft.number })
                : t('dtvOrder.work.issue'),
              issueDraft?.path ?? newPaperPath('transfer', orderId),
            ),
          ]
        : [],
    make: output.offered(record) ? [output.step] : [],
    check:
      inspection &&
      stateOf('check') !== 'waiting' &&
      !OVER.has(road?.status ?? '')
        ? [inspection]
        : [],
    receive:
      open &&
      mayReceive &&
      work?.entry?.may !== false &&
      stateOf('receive') === 'doing'
        ? [
            multi
              ? {
                  label: t('manufacturingScreens.workOrder.create.entry'),
                  onSelect: () => setReceiving(true),
                }
              : go(
                  t('manufacturingScreens.workOrder.create.entry'),
                  entryDraft?.path ?? newPaperPath('entry', orderId),
                ),
          ]
        : [],
    ship: mayShip
      ? [...new Set(road?.ready.map((one) => one.orderId))].map((id, _, all) =>
          go(
            all.length > 1
              ? words('road.shipTo', {
                  number:
                    road?.orders.find((order) => order.id === id)?.number ?? '',
                })
              : t('dtvOrder.ship'),
            shipPath(
              id,
              road?.ready.filter((one) => one.orderId === id),
            ),
          ),
        )
      : [],
  };
  return {
    actions,
    holders: {
      materials: work?.transfer?.holder,
      receive: work?.entry?.holder,
    },
    dialogs: (
      <>
        {output.dialogOf(page.bundle)}
        {receiving ? (
          <Suspense fallback={null}>
            <ReceiveSheet
              record={record}
              onClose={() => {
                setReceiving(false);
                page.reload();
              }}
            />
          </Suspense>
        ) : null}
      </>
    ),
  };
}

function StepBox({
  step,
  number,
  actions,
  main,
  holder,
}: {
  readonly step: WorkStep;
  readonly number: number;
  readonly actions: readonly Action[];
  readonly main: boolean;
  readonly holder: string | undefined;
}): ReactElement {
  const { t, words, figure } = usePlanWords();
  const { key, state, done, total, inspected, why, papers } = step;
  const look = STATE[state];
  const now = state === 'doing' || state === 'blocked';
  return (
    <li
      data-step={key}
      data-state={state}
      className={cn(
        'grid min-w-0 content-start gap-1 rounded-lg border px-3 py-2.5 text-13',
        look.box,
      )}
    >
      <span className='flex items-center gap-2'>
        <span
          aria-hidden
          className={cn(
            'grid size-5 shrink-0 place-items-center rounded-full border text-12 font-semibold tabular-nums',
            look.mark,
          )}
        >
          {state === 'done' ? (
            <Check className='size-3.5' />
          ) : state === 'blocked' ? (
            <Lock className='size-3' />
          ) : (
            number
          )}
        </span>
        <b className='min-w-0 text-sm break-words'>
          {words(`road.steps.${key}`)}
        </b>
      </span>
      <span
        className={cn(
          state === 'blocked'
            ? 'font-semibold text-destructive'
            : 'text-muted-foreground',
        )}
      >
        {words(`road.states.${state}`)}
      </span>
      {done !== null && total !== null ? (
        <span className='font-medium break-words tabular-nums'>
          {words(`road.figures.${step.byLine ? 'shipLines' : key}`, {
            done: figure(done),
            total: figure(total),
            operation: step.operation ?? '',
          })}
        </span>
      ) : null}
      {inspected ? (
        <span className='font-medium break-words tabular-nums'>
          {words(inspected.operation ? 'road.passedAt' : 'road.passed', {
            operation: inspected.operation ?? '',
            passed: figure(inspected.passed),
            checked: figure(inspected.checked),
          })}
        </span>
      ) : null}
      {why && saidInBox(step) ? (
        <span className='text-pretty break-words'>
          {words(`road.why.${why.code}`, { count: figure(why.count) })}
          {why.paper ? (
            <>
              {' '}
              <PaperLink to={stepPaperPath(why.paper)}>
                {why.paper.number ?? words('road.somePaper')}
              </PaperLink>
            </>
          ) : null}
        </span>
      ) : null}
      {papers.length ? (
        <span className='flex flex-wrap gap-x-2'>
          {papers.slice(-NAMED).map((paper, index) => (
            <span key={paper.id ?? index}>
              <PaperLink to={stepPaperPath(paper)}>
                {paper.number ?? words('road.somePaper')}
              </PaperLink>
              {['draft', 'returned', 'review'].includes(paper.status)
                ? ` (${words('road.unconfirmed')})`
                : ''}
            </span>
          ))}
          {papers.length > NAMED ? (
            <span className='text-muted-foreground'>
              {words('road.more', { count: papers.length - NAMED })}
            </span>
          ) : null}
        </span>
      ) : null}
      {holder && now ? (
        <span className='text-muted-foreground'>
          {t('homeBoard.assignedTo', { name: holder })}
        </span>
      ) : null}
      {actions.map((action) => (
        <Button
          key={action.label}
          type='button'
          size='sm'
          variant={main ? 'default' : 'outline'}
          className='mt-1 h-auto min-h-7 justify-self-start py-1 text-left whitespace-normal pointer-coarse:min-h-11'
          onClick={action.onSelect}
        >
          {action.label}
        </Button>
      ))}
      {now && !actions.length && !holder && state === 'doing' ? (
        <span className='text-muted-foreground'>
          {words('road.doneBy', {
            department: words(`road.departments.${STEP_DEPARTMENT[key]}`),
          })}
        </span>
      ) : null}
    </li>
  );
}

/** For whom the order is made: each sales order with its customer, its day and its contract. */
function RoadHead({ road }: { readonly road: Road }): ReactElement {
  const { t, words, moment } = usePlanWords();
  return (
    <div className='flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm'>
      {road.orders.length ? (
        road.orders.map((order, index) => (
          <span
            key={order.id ?? index}
            className='flex flex-wrap items-baseline gap-x-3 gap-y-0.5'
          >
            <span>
              {words('road.order')}{' '}
              <PaperLink
                to={
                  order.id
                    ? `/sales/orders/${encodeURIComponent(order.id)}`
                    : undefined
                }
              >
                {order.number ?? t('dtvPlan.someOrder')}
              </PaperLink>
            </span>
            {order.customerName ? (
              <span>
                {words('road.customer')}{' '}
                <PaperLink
                  to={
                    order.customerId
                      ? `/sales/customers/${encodeURIComponent(order.customerId)}`
                      : undefined
                  }
                >
                  {order.customerName}
                </PaperLink>
              </span>
            ) : null}
            {order.due ? (
              <span className='tabular-nums'>
                {words('road.due', { date: dayText(order.due) })}
              </span>
            ) : null}
            {order.contract ? (
              <span>
                {words('road.contract')}{' '}
                <PaperLink
                  to={
                    order.contract.id
                      ? `/sales/contracts/${encodeURIComponent(order.contract.id)}`
                      : undefined
                  }
                >
                  {order.contract.number ?? words('road.somePaper')}
                </PaperLink>
              </span>
            ) : null}
          </span>
        ))
      ) : (
        <span className='text-muted-foreground'>{t('dtvPlan.forStock')}</span>
      )}
      {road.priority === 'normal' ? null : (
        <b className='text-destructive'>
          {words(`priorities.${road.priority}`)}
        </b>
      )}
      {road.assignee ? (
        <span className='text-muted-foreground'>
          {words('road.assignee', { name: road.assignee })}
        </span>
      ) : null}
      {road.finishedOn ? (
        <b className='text-(--status-success) tabular-nums'>
          {words('road.finished', { date: dayText(road.finishedOn) })}
        </b>
      ) : road.plannedEnd && !OVER.has(road.status) ? (
        <span className='text-muted-foreground tabular-nums'>
          {words('road.plannedEnd', { moment: moment(road.plannedEnd) })}
        </span>
      ) : null}
    </div>
  );
}

/**
 * The road of a work order over its page (`../record-parts.ts`): the six steps from its release to the
 * customer, each with where it stands, one figure, its papers and its button; under them what is missing, said once.
 */
export default function WorkRoad({
  page,
}: {
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { words } = usePlanWords();
  const { record } = page.bundle;
  const orderId = textOf(record.id);
  const read = useListData<{ data: Road }>(roadPath(orderId), {
    keepPreviousData: true,
    scopes: [...SCOPES, 'documents/dtvInspection'],
  });
  const road = read.data?.data;
  const { actions, holders, dialogs } = useActions(page, road);
  const frame = 'grid gap-3 border-b px-4 py-4 sm:px-6';
  if (!road)
    return read.error ? (
      <p role='alert' className={cn(frame, 'text-sm text-destructive')}>
        {words('readFailed')}
      </p>
    ) : (
      <div className={frame}>
        <Skeleton className='h-36 w-full' />
      </div>
    );
  // Over: no step is left to take, and for whom it was made is still said, for the core's own line of the order gives way to this.
  if (road.status === 'cancelled')
    return (
      <section
        data-slot='dtv-work-road'
        aria-label={words('road.title')}
        className={frame}
      >
        <RoadHead road={{ ...road, priority: 'normal', assignee: null }} />
      </section>
    );
  const main = leading(
    road.steps,
    new Set(
      road.steps.flatMap(({ key }) => (actions[key]?.length ? [key] : [])),
    ),
  );
  return (
    <section
      data-slot='dtv-work-road'
      aria-label={words('road.title')}
      className={cn('@container/road', frame)}
    >
      <RoadHead road={road} />
      <ol className='grid gap-2 @min-[52rem]/road:grid-cols-6'>
        {road.steps.map((step, index) => (
          <StepBox
            key={step.key}
            step={step}
            number={index + 1}
            actions={actions[step.key] ?? []}
            main={main === step.key}
            holder={holders[step.key]}
          />
        ))}
      </ol>
      <NextDetails
        orderId={orderId}
        status={record.status}
        issuing={Boolean(actions.materials?.length)}
      />
      {dialogs}
    </section>
  );
}
