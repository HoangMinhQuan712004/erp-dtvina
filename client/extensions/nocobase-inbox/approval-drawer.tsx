import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { AlertCircle, CheckIcon, ClockIcon, RotateCcw } from 'lucide-react';
import { useState, type ReactElement, type ReactNode } from 'react';
import { Link } from 'react-router';

import { ItemThumb } from '#components/item-photo';
import { ApprovalDecisionBar } from '#components/approval/decision-bar';
import {
  asksApproval,
  useDocumentRoad,
  type DocumentRoad,
} from '#components/approval/road-model';
import { afterWords } from './after-words.js';
import { RoadStrip } from '#components/approval/road-view';
import {
  formatAmount,
  formatMoney,
  isMoneyField,
  moneyFieldAmong,
} from '#components/approval/money';
import {
  formatValue,
  personName,
  progressPath,
  refusalOf,
  taskPath,
  taskStatusKey,
  taskTone,
  type ProgressLevel,
  type ProgressRound,
  type TaskDetail,
} from '#components/approval/model';
import { fieldLabel } from '#components/approval/field-label';
import { PersonAvatar } from '#components/person-avatar';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import { dayText, momentText } from '#lib/day-text';
import { cn } from 'cn';

import { useCatalogRows } from '../../pages/stock/catalog-rows.js';
import { PaymentFacts } from './payment-facts.js';
import { dueWords, readLines } from './row-format.js';
import type { InboxRow } from './rows.js';
import { useDocumentHref } from './use-document-href.js';

/** `GET /approvals/tasks/:taskId/facts` (server/approval/facts.ts): a figure the person may not see is absent. */
interface TaskFacts {
  readonly lines: Readonly<
    Record<
      string,
      {
        readonly rate?: number;
        readonly stock?: number;
        readonly short?: number;
      }
    >
  >;
  readonly price?: { readonly item: string; readonly diff: number };
  readonly boughtFor?: {
    readonly count: number;
    readonly orders: readonly { id: string; number: string; open: boolean }[];
  };
  readonly owed?: number;
  readonly limit?: number;
  readonly over?: number;
}

/** At most this many particulars of the document under the amount: the gist, not the document page. */
const CURRENCY_FIELDS: ReadonlySet<string> = new Set([
  'currency',
  'conversionRate',
  'priceListCurrency',
  'plcConversionRate',
  'partyAccountCurrency',
]);

const PARTICULARS = 4;

/** The approval round the task belongs to, or the newest. */
function roundOf(
  rounds: readonly ProgressRound[] | undefined,
  runId: string,
): ProgressRound | undefined {
  return rounds?.find((round) => round.runId === runId) ?? rounds?.[0];
}

/**
 * What an approval task opens in the Inbox drawer (docs/design/inbox-redo.md, direction A): the amount large at the
 * top, its state and deadline, who sent it and the document's particulars, the lines of the document, the levels with
 * the state of each, and the decision bar. Everything comes from the real document; a block with nothing to show is
 * left out. The head (title, ‹ ›, close) is the caller's, handed the line it should say under the title.
 */
export function ApprovalDrawerContent({
  row,
  approved,
  hasNext,
  onApprove,
  onNext,
  onClose,
  onDecided,
  head,
  pane = false,
  bar,
}: {
  readonly onNext: () => void;
  readonly onClose: () => void;
  /**
   * The two-column pane (inbox.md rule 21): the head is drawn at the top of the scrolling column, which sits on the
   * pane's soft ground and is at most 760 px wide, instead of being a fixed bar above the scroller.
   */
  readonly pane?: boolean;
  /** The drawer's ‹ › × row below 1024 px: the pane's own head stands under it. */
  readonly bar?: ReactNode;
  readonly row: InboxRow;
  readonly approved: boolean;
  readonly hasNext: boolean;
  readonly onApprove: (
    comment: string,
    andNext: boolean,
    after?: string | Promise<string | undefined>,
  ) => void;
  /** After a decision on this task (a rejection, a consult): the list reads its tasks again. */
  readonly onDecided: () => void;
  /** The drawer's head, given the line under the title (null while it is not known). */
  readonly head: (subtitle: string | null) => ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const taskId = row.selection.kind === 'task' ? row.selection.id : '';
  // A decision is announced (`announceDecision`): the task is read again, so the drawer says what it is now.
  const detail = useListData<{ data: TaskDetail }>(taskPath(taskId), {
    scopes: ['approvals'],
  });
  const task = detail.data?.data;
  if (detail.error && !task) {
    const refusal = refusalOf(detail.error);
    return (
      <Shell pane={pane}>
        {head(null)}
        <div className={pane ? '' : 'p-4'}>
          <div
            role='alert'
            className='flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm'
          >
            <AlertCircle className='size-4 text-destructive' aria-hidden />
            <span className='min-w-0 flex-1'>
              {t(refusal.key ?? 'approval.task.failed')}
            </span>
            {refusal.status === 404 ? null : (
              <Button
                variant='outline'
                size='sm'
                className='pointer-coarse:min-h-11'
                onClick={detail.reload}
              >
                <RotateCcw aria-hidden />
                {t('approval.progress.retry')}
              </Button>
            )}
          </div>
        </div>
      </Shell>
    );
  }
  if (!task)
    return (
      <Shell pane={pane}>
        {head(null)}
        <div className='grid content-start gap-3 p-5' aria-busy='true'>
          <Skeleton className='h-4 w-20' />
          <Skeleton className='h-9 w-48' />
          <Skeleton className='h-24 w-full' />
          <Skeleton className='h-32 w-full' />
        </div>
      </Shell>
    );
  const loaded = (facts?: TaskFacts) => (
    <Loaded
      key={task.taskId}
      task={task}
      facts={facts}
      row={row}
      approved={approved}
      hasNext={hasNext}
      onApprove={onApprove}
      onNext={onNext}
      onClose={onClose}
      onDecided={onDecided}
      head={head}
      pane={pane}
      bar={bar}
      reload={detail.reload}
    />
  );
  return task.type === 'salesOrder' || task.type === 'purchaseOrder' ? (
    <WithFacts key={task.taskId} taskId={task.taskId}>
      {loaded}
    </WithFacts>
  ) : (
    loaded()
  );
}

function WithFacts({
  taskId,
  children,
}: {
  readonly taskId: string;
  readonly children: (facts?: TaskFacts) => ReactElement;
}): ReactElement {
  const facts = useListData<{ data: TaskFacts }>(`${taskPath(taskId)}/facts`);
  return children(facts.data?.data);
}

/** The approval's frame while it loads or fails: the pane's soft ground and 760 px column, or the drawer's plain column. */
function Shell({
  pane,
  children,
}: {
  readonly pane: boolean;
  readonly children: ReactNode;
}): ReactElement {
  return pane ? (
    <div className='h-full min-h-0 overflow-y-auto bg-muted/40'>
      <div className='mx-auto w-full max-w-[47.5rem] px-5 py-6 max-lg:px-4 max-lg:pt-2 max-lg:pb-6 xl:px-8 xl:py-7'>
        {children}
      </div>
    </div>
  ) : (
    <div className='flex h-full min-h-0 flex-col'>{children}</div>
  );
}

function Loaded({
  task,
  facts,
  row,
  approved,
  hasNext,
  onApprove,
  onNext,
  onClose,
  onDecided,
  head,
  pane,
  bar,
  reload,
}: {
  readonly onNext: () => void;
  readonly onClose: () => void;
  readonly bar: ReactNode;
  readonly pane: boolean;
  readonly task: TaskDetail;
  readonly facts: TaskFacts | undefined;
  readonly row: InboxRow;
  readonly approved: boolean;
  readonly hasNext: boolean;
  readonly onApprove: (
    comment: string,
    andNext: boolean,
    after?: string | Promise<string | undefined>,
  ) => void;
  readonly onDecided: () => void;
  readonly head: (subtitle: string | null) => ReactNode;
  readonly reload: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const api = useApiClient();
  const progress = useListData<{ data: readonly ProgressRound[] }>(
    progressPath(task.type, task.recordId),
    { scopes: ['approvals'] },
  );
  // A task decided while this drawer showed it ends with one way on, not with the buttons of the decision.
  const [openedWaiting] = useState(task.status === 'pending');
  const over = approved || (openedWaiting && task.status !== 'pending');
  const record = useListData<{ data: unknown }>(
    `documents/${encodeURIComponent(task.type)}/records/${encodeURIComponent(task.recordId)}`,
  );
  const round = roundOf(progress.data?.data, task.runId);
  const levels = round?.levels ?? [];
  const counted = levels.filter((level) => level.skipReason === null);
  // A work order is approved on what it makes; its materials carry no money on this screen.
  const making = task.type === 'workOrder' || task.type === 'bom';
  const lines = readLines(record.data?.data).map((line) =>
    making ? { ...line, rate: undefined, amount: null } : line,
  );
  const uoms = useCatalogRows('uom', making || (pane && lines.length > 0));
  // The pane draws the document as the mockup does (dv-q8-hop-thu): the road across, the lines, the buttons below.
  const { road } = useDocumentRoad(task.type, task.recordId, pane);
  const withRoad = pane && asksApproval(road?.rounds[0]);

  const money = moneyFieldAmong(task.fields ?? [], (name) =>
    Number.isFinite(Number(task.document?.[name])),
  );
  const amount = money
    ? Number(task.document?.[money.name])
    : (row.amount ?? null);
  // A document in the company's own currency says nothing with its currency and rates.
  const domestic = task.document?.currency === 'VND';
  const particulars = (task.fields ?? [])
    .filter(
      (field) =>
        field !== money &&
        !(domestic && CURRENCY_FIELDS.has(field.name)) &&
        !field.ref &&
        // What the discount is taken on is a choice of the entry screen (it would print its raw value), and a
        // discount of nothing says nothing (#316).
        field.name !== 'applyDiscountOn' &&
        !(
          /discount/iu.test(field.name) &&
          Number(task.document?.[field.name]) === 0
        ) &&
        task.document?.[field.name] != null &&
        task.document[field.name] !== '' &&
        // A reference the approver cannot name is an id: it says nothing (the name stands in its own field).
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-/iu.test(
          String(task.document[field.name]),
        ) &&
        !isMoneyField(field),
    )
    .slice(0, PARTICULARS);

  const waiting = task.status === 'pending' && !approved;
  const justApproved =
    approved || (over && task.status === 'approved') ? task.taskId : undefined;
  const typeName = t(task.typeTitle, { defaultValue: task.typeTitle });
  const partyName = task.document?.supplierName ?? task.document?.customerName;
  const party = typeof partyName === 'string' ? partyName : '';
  const docHref = useDocumentHref();
  // eslint-disable-next-line react/hook-use-state -- the moment the drawer opened, never set again
  const [now] = useState(Date.now);
  const due = dueWords(
    task.dueAt,
    task.status === 'pending' && task.dueAt !== null
      ? new Date(task.dueAt).getTime() < now
      : false,
    now,
    language,
    t,
  );
  // The document may go on to a later step, or come back: the word says what the reader did, not the document.
  const ownKey =
    approved || task.status === 'approved'
      ? 'approval.taskStatus.youApproved'
      : task.status === 'rejected' && round?.status === 'returned'
        ? 'approval.taskStatus.youReturned'
        : taskStatusKey(task.status);
  const subtitle = waiting
    ? task.level
      ? counted.length > 0
        ? t('inboxPage.drawer.waitingLevel', {
            level: task.level.index + 1,
            total: levels.length,
          })
        : t('inboxPage.drawer.waitingLevelOnly', {
            level: task.level.index + 1,
          })
      : t('inboxPage.drawer.waiting')
    : t(ownKey);

  const leading = pane ? (
    <Button
      variant='outline'
      className='!border-border !text-foreground pointer-coarse:min-h-11'
      nativeButton={false}
      data-action='open-target'
      render={<Link to={docHref(task.type, task.recordId) ?? ''} />}
    >
      {t('inboxPage.row.openDocument')}
    </Button>
  ) : undefined;

  return (
    <div className={cn('flex h-full min-h-0 flex-col', pane && 'bg-muted/40')}>
      {pane ? null : head(subtitle)}
      <div className='min-h-0 flex-1 overflow-y-auto'>
        {pane && bar ? (
          <div className='sticky top-0 z-10 bg-muted'>{bar}</div>
        ) : null}
        <div
          className={
            pane
              ? '@container px-9 py-6 max-xl:px-5 max-lg:px-4 max-lg:pt-2'
              : undefined
          }
        >
          {pane ? (
            <div
              data-slot='inbox-approval-head'
              className='mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-1'
            >
              <div className='grid min-w-0 gap-1'>
                <h2 className='text-20 leading-snug font-semibold tracking-tight wrap-anywhere'>
                  {waiting
                    ? t('inboxPage.drawer.waitsForYou', { type: typeName })
                    : typeName}
                </h2>
                <p className='flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground'>
                  <Link
                    to={docHref(task.type, task.recordId) ?? ''}
                    className='font-semibold text-primary tabular-nums hover:underline'
                  >
                    {task.number ?? t('inboxPage.row.openDocument')}
                  </Link>
                  {party ? <span>{party}</span> : null}
                </p>
              </div>
              {amount !== null && Number.isFinite(amount) ? (
                <span
                  data-testid='inbox-drawer-amount'
                  className='text-3xl leading-tight font-semibold tracking-tight tabular-nums'
                >
                  {formatMoney(amount, language)}
                </span>
              ) : null}
            </div>
          ) : null}
          <div
            className={
              pane
                ? 'grid content-start gap-4'
                : 'grid content-start gap-5 p-5 md:px-6'
            }
          >
            <div className='grid gap-2 empty:hidden'>
              {!pane && amount !== null && Number.isFinite(amount) ? (
                <div className='grid gap-1'>
                  <span className='text-[0.8125rem] text-muted-foreground'>
                    {t('inboxPage.drawer.total')}
                  </span>
                  <span
                    data-testid='inbox-drawer-amount'
                    className='text-3xl leading-tight font-semibold tracking-tight tabular-nums'
                  >
                    {formatMoney(amount, language)}
                  </span>
                </div>
              ) : null}
              <div className='flex flex-wrap items-center gap-2 empty:hidden'>
                {withRoad && waiting ? null : (
                  <StatusBadge
                    tone={taskTone(approved ? 'approved' : task.status)}
                  >
                    {t(ownKey)}
                  </StatusBadge>
                )}
                {task.kind !== 'original' ? (
                  <StatusBadge tone='info'>
                    {t(`approval.kinds.${task.kind}`, {
                      defaultValue: task.kind,
                    })}
                  </StatusBadge>
                ) : null}
                {due && waiting ? (
                  <StatusBadge
                    tone={due.overdue ? 'danger' : 'warning'}
                    dot={false}
                  >
                    <ClockIcon aria-hidden='true' />
                    {due.text}
                  </StatusBadge>
                ) : null}
              </div>
            </div>

            {withRoad && road ? (
              <RoadStrip road={road} justApproved={justApproved} />
            ) : null}

            <dl
              className={cn(
                'grid grid-cols-[minmax(6rem,auto)_1fr] items-center gap-x-4 gap-y-2.5 text-sm',
                pane && 'rounded-xl border bg-card px-4 py-3',
                withRoad && !task.delegatedFrom && 'hidden',
              )}
            >
              <dt className='text-muted-foreground'>
                {t('inboxPage.drawer.sender')}
              </dt>
              <dd className='flex min-w-0 items-center gap-2'>
                <PersonAvatar
                  id={task.submitter?.id ?? 'unknown'}
                  name={task.submitter?.name}
                  size={24}
                  decorative
                />
                <span className='min-w-0 font-semibold break-words'>
                  {personName(task.submitter, t('approval.progress.someone'))}
                </span>
              </dd>
              {particulars.map((field) => (
                <Particular
                  key={field.name}
                  label={fieldLabel(namedBy(task.fields, field), t)}
                  value={formatValue(
                    task.document?.[field.name],
                    field.type,
                    language,
                    t,
                  )}
                />
              ))}
              <dt className='text-muted-foreground'>
                {t('inboxPage.drawer.sentAt')}
              </dt>
              <dd>{momentText(task.submittedAt)}</dd>
              {task.delegatedFrom ? (
                <>
                  <dt className='text-muted-foreground'>
                    {t('approval.task.onBehalf')}
                  </dt>
                  <dd className='min-w-0 break-words'>
                    {personName(
                      task.delegatedFrom,
                      t('approval.progress.someone'),
                    )}
                  </dd>
                </>
              ) : null}
            </dl>

            {making ? (
              <MakesFacts
                record={
                  record.data?.data as Record<string, unknown> | undefined
                }
                uomName={uoms.name}
              />
            ) : null}

            {task.type === 'paymentEntry' ? (
              <PaymentFacts
                recordId={task.recordId}
                record={
                  record.data?.data as Record<string, unknown> | undefined
                }
              />
            ) : null}

            {lines.length > 0 ? (
              <FactLines
                lines={lines}
                facts={facts}
                uomName={pane ? uoms.name : null}
              />
            ) : null}
            {facts ? (
              <FactBoxes
                facts={facts}
                lines={lines}
                sales={task.type === 'salesOrder'}
              />
            ) : null}

            {!withRoad && levels.length > 0 ? (
              <ol
                data-testid='inbox-drawer-levels'
                aria-label={t('approval.progress.title')}
                className='grid gap-3'
              >
                {levels.map((level) => (
                  <LevelStep
                    key={level.index}
                    level={
                      justApproved &&
                      level.status === 'active' &&
                      task.level?.index === level.index
                        ? { ...level, status: 'passed', tasks: [] }
                        : level
                    }
                    levels={levels}
                    mine={task.level?.index === level.index && waiting}
                  />
                ))}
              </ol>
            ) : null}

            {task.comment && task.status !== 'pending' ? (
              <blockquote className='rounded-md bg-muted px-3 py-2 text-sm whitespace-pre-wrap'>
                {task.comment}
              </blockquote>
            ) : null}
          </div>
        </div>
      </div>
      {over ? (
        <div
          data-slot='inbox-decided-bar'
          className='sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-1px_0_var(--border)]'
        >
          {leading}
          <span
            role='status'
            className='me-auto min-w-0 text-sm font-medium text-muted-foreground max-sm:order-first max-sm:w-full'
          >
            {approved && task.status === 'pending'
              ? t('inboxPage.decide.approvedHint')
              : t(ownKey)}
          </span>
          {hasNext ? (
            <Button
              className='max-sm:flex-1 pointer-coarse:min-h-11'
              onClick={onNext}
            >
              {t('inboxPage.decide.openNext')}
            </Button>
          ) : (
            <Button
              variant='outline'
              className='max-sm:flex-1 pointer-coarse:min-h-11'
              onClick={onClose}
            >
              {t('inboxPage.decide.close')}
            </Button>
          )}
        </div>
      ) : (
        <ApprovalDecisionBar
          key={task.taskId}
          task={task}
          sticky
          leading={leading}
          deferApprove={(comment, andNext) => {
            // Work goes on only when this is the last level still open.
            const last = !counted.some(
              (level) =>
                level.index > (task.level?.index ?? 0) &&
                level.status !== 'passed' &&
                level.status !== 'carried',
            );
            const sentence = (found: DocumentRoad | undefined) =>
              afterWords(found, t, i18n.language);
            // Approved before the road arrived: ask for it now, the toast says it when it answers.
            const sent = !last
              ? undefined
              : road
                ? sentence(road)
                : api
                    .request<{ data: DocumentRoad }>({
                      path: `work/route/${encodeURIComponent(task.type)}/${encodeURIComponent(task.recordId)}`,
                    })
                    .then(
                      (response) => sentence(response.data),
                      () => undefined,
                    );
            onApprove(comment, andNext, sent);
          }}
          hasNext={hasNext}
          approved={approved}
          onDecided={() => {
            reload();
            onDecided();
          }}
        />
      )}
    </div>
  );
}

/** What a work order (or a bill of materials) makes, how much and by when. */
function MakesFacts({
  record,
  uomName,
}: {
  readonly record: Readonly<Record<string, unknown>> | undefined;
  readonly uomName: (id: string | null) => string;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const name = record?.itemName;
  const qty = Number(record?.qty ?? record?.quantity);
  if (typeof name !== 'string' || !name || !Number.isFinite(qty)) return null;
  const due = record?.expectedEndDate;
  const unit = uomName(typeof record?.uomId === 'string' ? record.uomId : null);
  return (
    <div
      data-testid='inbox-drawer-makes'
      className='rounded-[10px] border bg-card px-3.5 py-3'
    >
      <b className='block text-base break-words'>
        {name}
        {`, ${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 3 }).format(qty)} ${unit}`}
      </b>
      {typeof due === 'string' && due ? (
        <span className='text-sm text-muted-foreground'>
          {t('inboxPage.drawer.makesBy', {
            date: dayText(due),
          })}
        </span>
      ) : null}
    </div>
  );
}

/** The lines of the document: quantity and amount, and for a sales order what is in stock and, with the price group, the unit price. */
function FactLines({
  lines,
  facts,
  uomName,
}: {
  readonly lines: ReturnType<typeof readLines>;
  readonly facts: TaskFacts | undefined;
  readonly uomName: ((id: string | null) => string) | null;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  // One request for every picture of the screen.
  const catalog = useCatalogRows('item').byId;
  const picture = (item: string): string | null => {
    const file = catalog.get(item)?.imageFileId;
    return typeof file === 'string' ? file : null;
  };
  const number = (value: number) =>
    new Intl.NumberFormat(language, { maximumFractionDigits: 3 }).format(value);
  const of = (key: string) => facts?.lines[key];
  const rateOf = (line: (typeof lines)[number]) =>
    line.rate ?? of(line.key)?.rate;
  const priced = lines.some((line) => rateOf(line) !== undefined);
  const amounted = lines.some((line) => line.amount !== null);
  const discounted = lines.some((line) => line.discount !== undefined);
  const stocked = lines.some((line) => of(line.key)?.stock !== undefined);
  const short = (value: number | undefined) =>
    value ? (
      <span className='block text-xs font-semibold text-(--status-warning)'>
        {t('inboxPage.drawer.lineShort', { quantity: number(value) })}
      </span>
    ) : null;
  return (
    <div
      data-testid='inbox-drawer-lines'
      className='overflow-hidden rounded-[10px] border bg-card text-sm'
    >
      <div className='flex gap-2 bg-muted px-3.5 py-2 text-xs text-muted-foreground max-sm:hidden'>
        <span className='min-w-0 flex-1'>{t('inboxPage.drawer.lineName')}</span>
        <span className='w-18 text-right'>{t('inboxPage.drawer.lineQty')}</span>
        {uomName ? (
          <span className='-my-2 w-14 border-l py-2 pl-2'>
            {t('inboxPage.drawer.lineUom')}
          </span>
        ) : null}
        {priced ? (
          <span className='w-24 text-right @max-2xl:hidden'>
            {t('inboxPage.drawer.lineRate')}
          </span>
        ) : null}
        {discounted ? (
          <span className='w-14 text-right @max-2xl:hidden'>
            {t('inboxPage.drawer.lineDiscount')}
          </span>
        ) : null}
        {stocked ? (
          <span className='w-24 text-right @max-2xl:hidden'>
            {t('inboxPage.drawer.lineStock')}
          </span>
        ) : null}
        {amounted ? (
          <span className='w-30 text-right'>
            {t('inboxPage.drawer.lineAmount')}
          </span>
        ) : null}
      </div>
      <ul className='divide-y'>
        {lines.slice(0, 8).map((line) => {
          const fact = of(line.key);
          return (
            <li
              key={line.key}
              className='flex items-center gap-2 px-3.5 py-2.5'
            >
              {line.item ? (
                <ItemThumb
                  itemId={line.item}
                  fileId={picture(line.item)}
                  size={36}
                />
              ) : null}
              <span className='min-w-0 flex-1 self-center break-words'>
                <span className='font-semibold'>{line.name}</span>
                {/* A phone has no columns: quantity, unit and price read under the name (mockup dv-13). */}
                {line.qty === null ? null : (
                  <span className='block text-xs text-muted-foreground tabular-nums sm:hidden'>
                    {[
                      number(Number(line.qty)),
                      uomName ? uomName(line.uom) : '',
                      rateOf(line) === undefined
                        ? ''
                        : `x ${number(rateOf(line)!)}`,
                      line.discount === undefined
                        ? ''
                        : `${t('inboxPage.drawer.lineDiscount')} ${number(line.discount)}`,
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  </span>
                )}
                {fact || rateOf(line) !== undefined ? (
                  <span className='block text-xs text-muted-foreground tabular-nums max-sm:hidden @2xl:hidden'>
                    {rateOf(line) !== undefined
                      ? `${t('inboxPage.drawer.lineRate')} ${number(rateOf(line)!)}  `
                      : ''}
                    {line.discount !== undefined
                      ? `${t('inboxPage.drawer.lineDiscount')} ${number(line.discount)}  `
                      : ''}
                    {fact?.stock !== undefined
                      ? `${t('inboxPage.drawer.lineStock')} ${number(fact.stock)}`
                      : ''}
                    {short(fact?.short)}
                  </span>
                ) : null}
                <span className='sm:hidden'>{short(fact?.short)}</span>
              </span>
              <span className='w-18 text-right font-semibold tabular-nums max-sm:hidden'>
                {line.qty === null ? '' : number(Number(line.qty))}
              </span>
              {uomName ? (
                <span className='-my-2.5 flex w-14 items-center self-stretch border-l py-2.5 pl-2 max-sm:hidden'>
                  {uomName(line.uom)}
                </span>
              ) : null}
              {priced ? (
                <span className='w-24 text-right tabular-nums @max-2xl:hidden'>
                  {rateOf(line) === undefined ? '' : number(rateOf(line)!)}
                </span>
              ) : null}
              {discounted ? (
                <span className='w-14 text-right tabular-nums @max-2xl:hidden'>
                  {line.discount === undefined ? '' : number(line.discount)}
                </span>
              ) : null}
              {stocked ? (
                <span className='w-24 text-right tabular-nums @max-2xl:hidden'>
                  {fact?.stock === undefined ? '' : number(fact.stock)}
                  {short(fact?.short)}
                </span>
              ) : null}
              {amounted ? (
                <span className='w-30 text-right font-semibold tabular-nums'>
                  {line.amount !== null
                    ? formatAmount(line.amount, language)
                    : ''}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {lines.length > 8 ? (
        <p className='border-t px-3.5 py-2 text-xs text-muted-foreground'>
          {t('inboxPage.drawer.moreLines', { count: lines.length - 8 })}
        </p>
      ) : null}
    </div>
  );
}

/** The boxes under the lines (dv-q8, dv-r6): only those the server answered. */
function FactBoxes({
  facts,
  lines,
  sales,
}: {
  readonly facts: TaskFacts;
  readonly lines: ReturnType<typeof readLines>;
  readonly sales: boolean;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const money = (value: number) => formatMoney(value, i18n.language);
  const boxes: { key: string; value: ReactNode; tone?: string }[] = [];
  if (facts.price)
    boxes.push({
      key: 'priceChange',
      value:
        facts.price.diff === 0
          ? t('inboxPage.facts.priceSame')
          : t(
              facts.price.diff > 0
                ? 'inboxPage.facts.priceUp'
                : 'inboxPage.facts.priceDown',
              {
                item: facts.price.item,
                money: money(Math.abs(facts.price.diff)),
              },
            ),
      ...(facts.price.diff > 0 ? { tone: 'text-(--status-warning)' } : {}),
    });
  const first = facts.boughtFor?.orders[0];
  if (facts.boughtFor && first)
    boxes.push({
      key: 'boughtFor',
      value:
        facts.boughtFor.count === 1 ? (
          first.open ? (
            <Link
              className='text-primary hover:underline'
              to={`/manufacturing/work-orders/${first.id}`}
            >
              {first.number}
            </Link>
          ) : (
            first.number
          )
        ) : (
          t('inboxPage.facts.workOrders', { quantity: facts.boughtFor.count })
        ),
    });
  if (facts.owed !== undefined)
    boxes.push({
      key: sales ? 'customerOwes' : 'weOwe',
      value: money(facts.owed),
    });
  if (facts.limit !== undefined) {
    boxes.push({ key: 'limit', value: money(facts.limit) });
    boxes.push({
      key: 'after',
      value: facts.over
        ? t('inboxPage.facts.over', { money: money(facts.over) })
        : t('inboxPage.facts.within'),
      ...(facts.over ? { tone: 'text-destructive' } : {}),
    });
  }
  // What the warehouse cannot give this order.
  const short = lines.flatMap((line) => {
    const missing = facts.lines[line.key]?.short;
    return missing ? [{ name: line.name, missing }] : [];
  });
  if (sales && lines.some((line) => facts.lines[line.key]?.stock !== undefined))
    boxes.push({
      key: 'stockShort',
      value:
        short.length === 0
          ? t('inboxPage.facts.stockEnough')
          : short.length === 1
            ? t('inboxPage.facts.stockShortOne', {
                item: short[0].name,
                quantity: new Intl.NumberFormat(i18n.language).format(
                  short[0].missing,
                ),
              })
            : t('inboxPage.facts.stockShortMany', { quantity: short.length }),
      ...(short.length ? { tone: 'text-(--status-warning)' } : {}),
    });
  if (!boxes.length) return null;
  return (
    <dl
      data-testid='inbox-drawer-facts'
      className='grid divide-y rounded-[10px] border bg-card @lg:auto-cols-fr @lg:grid-flow-col @lg:divide-x @lg:divide-y-0'
    >
      {boxes.map((box) => (
        <div key={box.key} className='grid content-start gap-0.5 px-3.5 py-2.5'>
          <dt className='text-xs text-muted-foreground'>
            {t(`inboxPage.facts.${box.key}`)}
          </dt>
          <dd className={cn('text-sm font-semibold break-words', box.tone)}>
            {box.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** `supplierName` holds the words of `supplier`: it reads under that field's label. */
function namedBy(
  fields: TaskDetail['fields'],
  field: NonNullable<TaskDetail['fields']>[number],
): NonNullable<TaskDetail['fields']>[number] {
  const owner = field.name.replace(/Name$/u, '');
  return owner === field.name
    ? field
    : (fields?.find((other) => other.name === owner) ?? field);
}

function Particular({
  label,
  value,
}: {
  readonly label: string;
  readonly value: string;
}): ReactElement {
  return (
    <>
      <dt className='text-muted-foreground'>{label}</dt>
      <dd className='min-w-0 break-words'>{value}</dd>
    </>
  );
}

/** One level of the round, with the state of it in words: done and when, yours, waiting on someone, or still to come. */
function LevelStep({
  level,
  levels,
  mine,
}: {
  readonly level: ProgressLevel;
  readonly levels: readonly ProgressLevel[];
  readonly mine: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const number = level.index + 1;
  const previous = [...levels]
    .reverse()
    .find((other) => other.index < level.index && other.skipReason === null);
  const state = levelState(level, previous, mine, t, i18n.language);
  const done = level.status === 'passed' || level.status === 'carried';
  const active = level.status === 'active';
  return (
    <li
      data-level-state={level.skipReason ? 'skipped' : level.status}
      className={cn(
        'flex items-center gap-3 text-sm',
        !done && !active && 'text-muted-foreground',
        level.skipReason !== null && 'line-through',
      )}
    >
      <span
        aria-hidden='true'
        className={cn(
          'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
          done
            ? 'bg-(--status-success-background) text-(--status-success)'
            : active
              ? 'bg-primary text-primary-foreground'
              : 'bg-muted text-muted-foreground',
        )}
      >
        {done ? <CheckIcon className='size-3.5' /> : number}
      </span>
      <span className={cn('min-w-0 break-words', active && 'font-semibold')}>
        {mine
          ? t('inboxPage.drawer.levelYou', {
              level: number,
              title: level.title,
            })
          : t('inboxPage.drawer.levelNamed', {
              level: number,
              title: level.title,
            })}
        {state ? `, ${state}` : ''}
      </span>
    </li>
  );
}

/** The words after a level's name: done and when, rejected, skipped, who it waits on, or what it waits for. */
function levelState(
  level: ProgressLevel,
  previous: ProgressLevel | undefined,
  mine: boolean,
  t: (key: string, options?: Record<string, unknown>) => string,
  language: string,
): string | null {
  if (level.skipReason !== null) return t('inboxPage.drawer.levelSkipped');
  if (level.status === 'passed' || level.status === 'carried') {
    const decided = level.tasks
      .filter((task) => task.decidedAt)
      .sort((a, b) => (b.decidedAt ?? '').localeCompare(a.decidedAt ?? ''))[0];
    return decided?.decidedAt
      ? t('inboxPage.drawer.levelApproved', {
          time: new Date(decided.decidedAt).toLocaleTimeString(language, {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
          }),
        })
      : t('inboxPage.drawer.levelApprovedPlain');
  }
  if (level.status === 'rejected') return t('inboxPage.drawer.levelRejected');
  if (level.status === 'active') {
    if (mine) return null;
    const who = level.tasks
      .filter((task) => task.status === 'pending')
      .map((task) => personName(task.assignee, ''))
      .filter(Boolean)
      .join(', ');
    return who ? t('inboxPage.drawer.levelWaitingFor', { who }) : null;
  }
  return previous
    ? t('inboxPage.drawer.levelAfter', { level: previous.index + 1 })
    : null;
}
