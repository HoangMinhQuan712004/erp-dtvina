import { ArrowRight } from 'lucide-react';
import type { ReactElement } from 'react';

import type { RecordPageContextValue } from '#components/record-page/context';
import { useListData } from '#hooks/use-list-data';

import type {
  Chain,
  WorkNow,
} from '../../../../server/project/dtvina/plan/chain.js';
import { textOf } from '../../../pages/catalogs/form-model.js';
import { WORK_ORDER_PATH } from '../../../pages/manufacturing/work-order/model.js';
import { SCOPES } from '../order/use-order-next.js';
import { PaperLink } from './refs.js';
import { usePlanWords } from './words.js';

const IN_FORCE: readonly string[] = ['approved', 'active', 'completed'];
/** Why a step is held up says who frees it, better than the step does. */
const BY_REASON: ReadonlySet<string> = new Set([
  'missing',
  'waits',
  'noMaterial',
  'failed',
  'lacking',
  'paused',
]);

/** The key of the sentence that says what comes after a paper, and who does it (`dtvPlan.chain.steps`). */
export function nextAfter(
  type: string,
  { step, why }: Pick<WorkNow, 'step' | 'why'>,
): string {
  // What was asked for has to be ordered first, whatever else the work order waits for.
  if (type === 'materialRequest') return 'request';
  if (!step) return type === 'dtvGoodsIssue' ? 'collect' : 'over';
  if (step.state === 'blocked' && why && BY_REASON.has(why)) return why;
  return step.key === 'make' && !step.operation ? 'makePlain' : step.key;
}

/**
 * Over a paper of the workshop: "Thuộc lệnh … đơn … khách …", each a link, and once the paper is confirmed what comes next and who
 * does it. A paper of no work order and no order says nothing.
 */
export default function PaperChain({
  type,
  page,
}: {
  readonly type: string;
  readonly page: RecordPageContextValue;
}): ReactElement | null {
  const { words } = usePlanWords();
  const { id, status } = page.bundle.record;
  const chain = useListData<{ data: Chain }>(
    `dtv/plan/papers/${type}/${encodeURIComponent(textOf(id))}`,
    { keepPreviousData: true, scopes: [...SCOPES, 'documents/dtvInspection'] },
  ).data?.data;
  if (!chain || (!chain.works.length && !chain.orders.length)) return null;
  const confirmed = IN_FORCE.includes(textOf(status));
  const { works, orders } = chain;
  const several = works.length > 1;
  // One sentence for the works that wait for the same thing.
  const next = new Map<string, WorkNow[]>();
  for (const work of works) {
    const key = nextAfter(type, work);
    const said = words(`chain.steps.${key}`, {
      operation: work.step?.operation ?? '',
    });
    next.set(said, [...(next.get(said) ?? []), work]);
  }
  const link = (work: WorkNow, index: number): ReactElement => (
    <span key={work.id ?? index}>
      {index ? ', ' : ''}
      <PaperLink
        to={
          work.id
            ? `${WORK_ORDER_PATH}/${encodeURIComponent(work.id)}`
            : undefined
        }
      >
        {work.number ?? words('lines.someWork')}
      </PaperLink>
    </span>
  );
  return (
    <div
      data-slot='dtv-paper-chain'
      className='grid gap-1 border-b bg-muted/40 px-4 py-2.5 text-sm sm:px-6'
    >
      <p className='flex flex-wrap items-baseline gap-x-4 gap-y-0.5'>
        {works.length ? (
          <span>
            {words('chain.work')} {works.map(link)}
          </span>
        ) : null}
        {orders.map((order, index) => (
          <span key={order.id ?? index}>
            {words(works.length ? 'chain.order' : 'chain.onlyOrder')}{' '}
            <PaperLink
              to={
                order.id
                  ? `/sales/orders/${encodeURIComponent(order.id)}`
                  : undefined
              }
            >
              {order.number ?? words('someOrder')}
            </PaperLink>
            {order.customerName
              ? `, ${words('chain.customer')} ${order.customerName}`
              : ''}
          </span>
        ))}
      </p>
      {confirmed && works.length ? (
        <p role='status' className='flex items-start gap-1.5'>
          <ArrowRight
            aria-hidden
            className='mt-0.5 size-4 shrink-0 text-primary'
          />
          <span className='min-w-0 text-pretty break-words'>
            <b className='font-semibold'>{words('chain.next')}</b>{' '}
            {[...next].map(([said, own], index) => (
              <span key={said}>
                {index ? ' ' : ''}
                {several && next.size > 1
                  ? `${words('chain.on', { number: own.map(({ number }) => number ?? words('lines.someWork')).join(', ') })} `
                  : ''}
                {said}
              </span>
            ))}
          </span>
        </p>
      ) : null}
    </div>
  );
}
