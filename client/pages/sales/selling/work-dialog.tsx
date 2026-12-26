/**
 * The question a change of a confirmed sales order asks about its work orders (mocks `noi-7`, `noi-10`): lower, keep or
 * stop on fewer; a new work order or later on more; stop or run on when the order is cancelled or closed. The server does
 * the whole change in one transaction (`server/sales/order-work.ts`).
 */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { type ReactElement, useState } from 'react';
import { Link } from 'react-router';
import { cn } from 'cn';

import { shownMark } from '#lib/content-mark';
import { DocDialog } from '#components/document-form';
import { Checkbox } from '#components/ui/checkbox';
import { Textarea } from '#components/ui/textarea';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';
import { formatAmount } from '../../catalogs/form-model.js';
import { refusalText } from './refusal-text.js';
import {
  useTellOwners,
  type LineAction,
  type OrderImpact,
  type WorkAnswer,
} from './work-impact.js';

interface Option {
  readonly value: LineAction;
  readonly title: string;
  readonly hint: string;
  readonly disabled?: boolean;
}

function Cards({
  label,
  options,
  value,
  onChange,
}: {
  readonly label: string;
  readonly options: readonly Option[];
  readonly value: LineAction;
  readonly onChange: (next: LineAction) => void;
}): ReactElement {
  return (
    <div
      role='radiogroup'
      aria-label={label}
      className='grid gap-2 sm:grid-flow-col sm:auto-cols-fr'
    >
      {options.map((option) => (
        <button
          key={option.value}
          type='button'
          role='radio'
          aria-checked={value === option.value}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
          className={cn(
            'grid content-start gap-1 rounded-lg border px-4 py-3 text-left disabled:opacity-50',
            value === option.value && 'border-2 border-primary bg-primary/5',
          )}
        >
          <span
            className={cn(
              'text-14 font-semibold',
              value === option.value && 'text-primary',
            )}
          >
            {option.title}
          </span>
          <span className='text-12 text-muted-foreground'>{option.hint}</span>
        </button>
      ))}
    </div>
  );
}

/** Sums what the work orders of one line brought and have made. */
const sums = (line: OrderImpact['lines'][number]) => ({
  brought: line.workOrders.reduce((sum, order) => sum + order.qty, 0),
  made: line.workOrders.reduce((sum, order) => sum + order.made, 0),
  floor: line.workOrders.reduce((sum, order) => sum + order.floor, 0),
});

/** What stays where when these work orders stop (#284); nothing to say when nothing was made or issued. */
function leftBehind(
  orders: OrderImpact['lines'][number]['workOrders'],
  say: (key: string) => string,
): string {
  const stock = orders.some((order) => order.made > 0);
  const wip = orders.some((order) => order.wip);
  const issued = orders.some((order) => order.issued);
  return [
    ...(stock ? [say('keptStock')] : []),
    ...(wip ? [say('keptFloor')] : issued ? [say('keptMaterial')] : []),
  ].join('. ');
}

/** Which answers change something on fewer: one that ends as "keep" does is not offered (#231). */
const useful = (line: OrderImpact['lines'][number]) => {
  const { brought, made, floor } = sums(line);
  return {
    reduce: line.to > 0 && Math.max(line.to, floor) < brought,
    stop: brought - made > 0,
  };
};

export function WorkDialog({
  mode,
  number,
  impact,
  busy,
  failure,
  onBack,
  onConfirm,
}: {
  readonly mode: 'change' | 'cancel' | 'close';
  readonly number: string;
  readonly impact: OrderImpact;
  readonly busy: boolean;
  readonly failure?: string;
  readonly onBack: () => void;
  readonly onConfirm: (answer: WorkAnswer) => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const ending = mode !== 'change';
  const allAllowed = impact.lines.every((line) =>
    line.workOrders.every((order) => order.allowed),
  );
  const [actions, setActions] = useState<Record<string, LineAction>>(() =>
    Object.fromEntries(
      impact.lines.map((line) => [
        line.lineId,
        line.to > line.from
          ? 'add'
          : !line.workOrders.every((order) => order.allowed)
            ? 'keep'
            : useful(line).reduce
              ? 'reduce'
              : // A line taken off the order: nothing to lower to, only stop or keep (#222).
                line.to === 0 && useful(line).stop
                ? 'stop'
                : 'keep',
      ]),
    ),
  );
  const [work, setWork] = useState<'stop' | 'keep'>('stop');
  const [requests, setRequests] = useState<readonly string[]>(() =>
    impact.requests
      .filter((request) => request.draft)
      .map((request) => request.id),
  );
  const [reason, setReason] = useState('');
  const n = (value: number): string =>
    formatAmount(String(value), i18n.language);
  const t_ = (key: string, values?: Record<string, unknown>): string =>
    String(t(`shortForms.orderWork.${key}`, values));

  // A work order that makes other goods too: "stop" takes only this good off it (#222).
  const sharedLine = (line: OrderImpact['lines'][number]): boolean =>
    line.workOrders.some((order) => order.shared);
  // Every line being stopped leaves its work order running for the other goods.
  const onlyGoods = impact.lines
    .filter((line) => actions[line.lineId] === 'stop')
    .every(sharedLine);

  const first = impact.lines[0];
  const title = ending
    ? t_(mode === 'cancel' ? 'cancelTitle' : 'closeTitle', { number })
    : impact.lines.length === 1
      ? t_(first.to === 0 ? 'droppedTitle' : first.to > first.from ? 'moreTitle' : 'fewerTitle', {
          item: first.itemName,
          from: n(first.from),
          to: n(first.to),
        })
      : t_('changeTitle', { number });
  const primary = ending
    ? t_(mode === 'cancel' ? 'cancelSave' : 'closeSave')
    : Object.values(actions).includes('add')
      ? t_('saveAdd')
      : Object.values(actions).includes('reduce')
        ? t_('saveReduce')
        : Object.values(actions).includes('stop')
          ? t_(onlyGoods ? 'saveDropGood' : 'saveStop')
          : t_('save');

  return (
    <DocDialog
      open
      onClose={onBack}
      size='lg'
      title={title}
      cancelLabel={String(t('shortForms.dismiss'))}
      busy={busy}
      // Why the button is grey, beside it.
      note={
        ending && work === 'stop' && !allAllowed
          ? t_('notAllowed')
          : ending && !reason.trim()
            ? t_('reasonNeeded', { action: primary })
            : undefined
      }
      primary={{
        label: primary,
        onSelect: () =>
          onConfirm({
            lines: impact.lines.map((line) => ({
              lineId: line.lineId,
              action: actions[line.lineId],
            })),
            work,
            requests,
            reason: reason.trim(),
          }),
        disabled:
          ending && (!reason.trim() || (work === 'stop' && !allAllowed)),
      }}
    >
      <div
        className='grid gap-3 px-4 py-3 sm:px-(--overlay-pad)'
        data-slot='order-work'
      >
        {failure ? (
          <p role='alert' className='text-13 text-destructive'>
            {failure}
          </p>
        ) : null}
        {impact.lines.map((line) => {
          const { brought, made, floor } = sums(line);
          const offer = useful(line);
          const several = sharedLine(line);
          const more = line.to > line.from;
          const scale = Math.max(brought, line.to, 1);
          const still =
            ending || more ? brought - made : Math.max(line.to - made, 0);
          const rest = ending
            ? 0
            : more
              ? line.to - brought
              : brought - made - still;
          const allowed = line.workOrders.every((order) => order.allowed);
          const dropped = !ending && line.to === 0;
          const action = actions[line.lineId];
          return (
            <section key={line.lineId} className='grid gap-3'>
              <div className='grid gap-2 rounded-lg border px-4 py-3'>
                {line.workOrders.map((order) => (
                  <div
                    key={order.id}
                    className='flex flex-wrap items-baseline gap-x-3 gap-y-1'
                  >
                    <Link
                      to={`/manufacturing/work-orders/${order.id}`}
                      className='text-14 font-semibold text-primary'
                    >
                      {order.number ?? t_('draftOrder')}
                    </Link>
                    {order.owner ? (
                      <span className='text-13 text-muted-foreground'>
                        {t_('owner', { name: order.owner.name })}
                      </span>
                    ) : null}
                    {dropped && !order.made ? null : (
                      <span className='ml-auto text-13 font-semibold'>
                        {t_('progress', {
                          made: n(order.made),
                          qty: n(order.qty),
                        })}
                      </span>
                    )}
                    {order.wip ? (
                      <span className='w-full text-13 text-muted-foreground'>
                        {t_('wip', {
                          qty: n(order.wip.qty),
                          step: order.wip.step,
                        })}
                      </span>
                    ) : null}
                    {order.status === 'review' ? (
                      <span className='w-full text-13 text-tone-amber-foreground'>
                        {t_(ending ? 'inReviewEnd' : 'inReview')}
                      </span>
                    ) : null}
                  </div>
                ))}
                {impact.lines.length > 1 ? (
                  <p className='text-12 text-muted-foreground'>
                    {line.itemName}
                  </p>
                ) : null}
                <div
                  className='flex h-2.5 overflow-hidden rounded-full bg-muted'
                  aria-hidden
                >
                  <span
                    className='bg-tone-green'
                    style={{ width: `${(made / scale) * 100}%` }}
                  />
                  {!ending ? (
                    <span
                      className='bg-tone-blue/45'
                      style={{ width: `${(still / scale) * 100}%` }}
                    />
                  ) : null}
                  {more ? (
                    <span
                      className='bg-tone-amber/70'
                      style={{ width: `${(rest / scale) * 100}%` }}
                    />
                  ) : null}
                </div>
                <div className='flex flex-wrap gap-x-5 text-12 text-muted-foreground'>
                  {dropped && !made ? null : (
                    <span>
                      {t_('made')} <b className='text-tone-green-foreground'>{n(made)}</b>
                    </span>
                  )}
                  {dropped || (!more && !still) ? null : (
                    <span>
                      {t_(ending ? 'notMade' : more ? 'making' : 'stillToMake')}{' '}
                      <b className='text-foreground'>{n(still)}</b>
                    </span>
                  )}
                  {rest > 0 ? (
                    <span>
                      {t_(more ? 'noOrder' : 'notWanted')}{' '}
                      <b className='text-foreground'>{n(rest)}</b>
                    </span>
                  ) : null}
                </div>
              </div>
              {!ending ? (
                <Cards
                  label={line.itemName}
                  value={action}
                  onChange={(next) =>
                    setActions((held) => ({ ...held, [line.lineId]: next }))
                  }
                  options={(
                    dropped
                      ? [
                          {
                            value: 'keep' as const,
                            title: t_('keep', { qty: n(brought) }),
                            hint: t_('keepHint', { qty: n(brought) }),
                          },
                          {
                            value: 'stop' as const,
                            title: t_(several ? 'dropGood' : 'stopDrop'),
                            hint: [
                              ...(several ? [t_('dropGoodHint')] : []),
                              leftBehind(line.workOrders, t_) ||
                                (several ? '' : t_('stopDropHint')),
                            ]
                              .filter(Boolean)
                              .join('. '),
                            disabled: !allowed,
                          },
                        ]
                      : more
                      ? [
                          {
                            value: 'add' as const,
                            title: t_('add', { qty: n(line.to - brought) }),
                            hint: t_('addHint'),
                          },
                          {
                            value: 'later' as const,
                            title: t_('later'),
                            hint: t_('laterHint', {
                              qty: n(line.to - brought),
                            }),
                          },
                        ]
                      : [
                          {
                            value: 'reduce' as const,
                            title: t_('reduce', {
                              qty: n(Math.max(line.to, floor)),
                            }),
                            hint:
                              line.to < floor
                                ? t_('reduceFloor', { qty: n(floor) })
                                : t_('reduceHint', {
                                    qty: n(Math.max(line.to - made, 0)),
                                  }),
                            disabled: !allowed,
                          },
                          {
                            value: 'keep' as const,
                            title: t_('keep', { qty: n(brought) }),
                            hint: t_('keepHint', { qty: n(brought - line.to) }),
                          },
                          {
                            value: 'stop' as const,
                            title: t_(several ? 'dropGood' : 'stop'),
                            hint: [
                              t_('stopHint', {
                                made: n(made),
                                short: n(Math.max(line.to - made, 0)),
                              }),
                              leftBehind(line.workOrders, t_),
                              ...(several ? [t_('dropGoodHint')] : []),
                            ]
                              .filter(Boolean)
                              .join('. '),
                            disabled: !allowed,
                          },
                        ]
                  ).filter(
                    (option: Option) =>
                      (option.value !== 'reduce' || offer.reduce) &&
                      (option.value !== 'stop' || offer.stop),
                  )}
                />
              ) : null}
              {!allowed && (ending || more || offer.reduce || offer.stop) ? (
                <p className='text-12 text-muted-foreground'>
                  {t_('notAllowed')}
                </p>
              ) : null}
            </section>
          );
        })}
        {ending ? (
          <Cards
            label={title}
            value={work}
            onChange={(next) => setWork(next === 'keep' ? 'keep' : 'stop')}
            options={[
              {
                value: 'stop',
                title: t_('stop'),
                hint: leftBehind(
                  impact.lines.flatMap((line) => line.workOrders),
                  t_,
                ),
                disabled: !allAllowed,
              },
              {
                value: 'keep',
                title: t_('runOn'),
                hint: t_('runOnHint'),
                disabled: !allAllowed,
              },
            ]}
          />
        ) : null}
        {impact.requests.map((request) => (
          <label
            key={request.id}
            className='flex items-start gap-3 rounded-lg border px-4 py-3 text-13'
          >
            {request.draft ? (
              <Checkbox
                checked={requests.includes(request.id)}
                onCheckedChange={(on) =>
                  setRequests((held) =>
                    on === true
                      ? [...held, request.id]
                      : held.filter((id) => id !== request.id),
                  )
                }
              />
            ) : null}
            <span className='min-w-0 flex-1'>
              {request.rows.map((row) => (
                <span key={row.itemName} className='block'>
                  {ending
                    ? t_('requestDrop', {
                        qty: n(row.from),
                        uom: row.uom,
                        item: row.itemName,
                      })
                    : t_('requestLower', {
                        item: row.itemName,
                        from: n(row.from),
                        to: n(row.to),
                        uom: row.uom,
                      })}
                </span>
              ))}
              {!request.draft ? (
                <span className='block text-muted-foreground'>
                  {t_(request.locked ? 'requestLocked' : 'requestConfirmed')}
                </span>
              ) : null}
            </span>
            <Link
              to={`/purchasing/material-requests/${request.id}`}
              className='font-semibold text-primary'
            >
              {request.number}
            </Link>
          </label>
        ))}
        {ending ? (
          <label className='grid gap-1 text-12 text-muted-foreground'>
            <span>
              {t_('reason')} <b className='text-destructive'>*</b>
            </span>
            <Textarea
              value={reason}
              required
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
              className='text-13 text-foreground'
            />
          </label>
        ) : null}
      </div>
    </DocDialog>
  );
}

export function EndOrderWorkDialog({
  step,
  orderId,
  number,
  impact,
  onClose,
}: {
  readonly step: 'cancel' | 'close';
  readonly orderId: string;
  readonly number: string;
  readonly impact: OrderImpact;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const tellOwners = useTellOwners();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();

  async function save(answer: WorkAnswer): Promise<void> {
    const path = `sales/orders/${encodeURIComponent(orderId)}/endWithWork`;
    const json = {
      step,
      reason: answer.reason,
      work: answer.work,
      requests: answer.requests,
      mark: shownMark('salesOrder', orderId),
    };
    setBusy(true);
    setFailure(undefined);
    try {
      const sent = await submission.run({ path, json }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!sent) {
        setBusy(false);
        return;
      }
    } catch (error) {
      settleSubmission(submission, error);
      setFailure(refusalText(error, t, t('sales.screens.order.update.failed')));
      setBusy(false);
      return;
    }
    await tellOwners(impact, number);
    announceDataChange({
      scopes: ['documents/salesOrder', 'documents/workOrder'],
    });
    toaster.show({
      type: 'success',
      title: String(t(`shortForms.orderWork.${step}Done`, { number })),
    });
    onClose();
  }

  return (
    <WorkDialog
      mode={step}
      number={number}
      impact={impact}
      busy={busy}
      failure={failure}
      onBack={onClose}
      onConfirm={(answer) => void save(answer)}
    />
  );
}
