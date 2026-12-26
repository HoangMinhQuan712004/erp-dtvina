import { useApiClient, useToaster } from '@nocobase/app-client';
import { goodsText } from '../../pages/work/model.js';
import { RecordLink } from '#components/record-link';
import { useTranslation } from '@nocobase/i18n/client';
import {
  AlertCircle,
  ArrowRightLeft,
  CalendarClock,
  ClipboardList,
  FilePlus2,
  Hand,
  RotateCcw,
  Scissors,
  Undo2,
  UserRoundCheck,
} from 'lucide-react';
import { useId, useState, type ReactElement, type ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { documentTypeTone } from '#components/command-palette-model';
import { IconTile } from '#components/icon-tile';
import {
  FormDialog,
  FormField,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Skeleton } from '#components/ui/skeleton';
import { Textarea } from '#components/ui/textarea';
import { relativeTime } from '#extensions/nocobase-inbox/model';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  useSubmissions,
} from '#hooks/use-submissions';
import { cn } from '#lib/utils';

import { useWorkLinks } from './use-work-links.js';
import { DispatchDialog } from './dispatch-dialog.js';
import {
  itemPath,
  typeWord,
  workRefusal,
  workTitleParts,
  type WorkDetail,
} from './model.js';
import { momentText } from '#lib/day-text';

/**
 * One work item in a detail pane (assignment.md, "Hộp thư"): what to create from which document, the unit that gave
 * it, the deadline, the lines when it was split, why it came back, and what the viewer may do now, pinned to the
 * bottom: "Lập B" and "Trả lại" for its assignee, "Chia cho…", "Tự làm" and "Tách dòng" for a dispatcher of its queue,
 * "Nhận" in a shared queue, "Chia lại" for a dispatcher above.
 */
export function WorkPanel({
  itemId,
  header,
  onChanged,
}: {
  readonly itemId: string;
  readonly header?: ReactNode;
  /** After an action, such as to refresh the list the item came from. */
  readonly onChanged?: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const detail = useListData<{ data: WorkDetail }>(itemPath(itemId));
  const links = useWorkLinks();
  const item = detail.data?.data;
  if (detail.error && !item) {
    const refusal = workRefusal(detail.error);
    return (
      <div className='grid gap-3 p-4'>
        {header}
        <div
          role='alert'
          className='flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm'
        >
          <AlertCircle className='size-4 text-destructive' aria-hidden />
          <span className='min-w-0 flex-1'>
            {t(
              refusal.reason === 'ITEM_NOT_FOUND'
                ? 'assignment.errors.ITEM_NOT_FOUND'
                : 'assignment.inbox.failed',
            )}
          </span>
          <Button
            variant='outline'
            size='sm'
            className='pointer-coarse:min-h-11'
            onClick={detail.reload}
          >
            <RotateCcw aria-hidden />
            {t('assignment.retry')}
          </Button>
        </div>
      </div>
    );
  }
  if (!item)
    return (
      <div className='grid gap-3 p-4' aria-busy='true'>
        {header}
        <Skeleton className='h-10 w-2/3' />
        <Skeleton className='h-28 w-full' />
      </div>
    );
  const { target, source } = workTitleParts(item, t);
  // The message and the work say enough to do it without opening the source, which the person may not (#305).
  const goods = goodsText(item, t, i18n.language);
  const party = item.summary?.party;
  const sourceDue = item.summary?.due;
  const overdue =
    (item.status === 'queued' || item.status === 'assigned') && item.overdue;
  const paused = item.sourceStatus === 'paused';
  return (
    <div className='flex min-h-full flex-col'>
      <div className='grid flex-1 content-start gap-4 p-4'>
        {header}
        <div className='flex min-w-0 items-start gap-3'>
          <IconTile
            icon={ClipboardList}
            tone={documentTypeTone(item.target.type, item.target.tone)}
            size={40}
          />
          <div className='grid min-w-0 flex-1 gap-1'>
            <h2 className='text-lg leading-snug font-semibold break-words'>
              {/* A paper's number is never broken over two lines. */}
              {t('assignment.make', { target, source })
                .split(source)
                .flatMap((part, index) =>
                  index
                    ? [
                        <span key='source' className='whitespace-nowrap'>
                          {source}
                        </span>,
                        part,
                      ]
                    : [part],
                )}
            </h2>
            <div className='flex flex-wrap items-center gap-2'>
              {/* A work item's state is a grey label: it is not the document's status. */}
              <StatusBadge tone='neutral' dot={false}>
                {t(`assignment.status.${item.status}`)}
              </StatusBadge>
              {paused ? (
                <span className='text-sm text-muted-foreground'>
                  {t('assignment.inbox.sourcePaused')}
                </span>
              ) : null}
            </div>
          </div>
        </div>
        <dl className='grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm'>
          <dt className='text-muted-foreground'>
            {t('assignment.fields.source')}
          </dt>
          <dd className='min-w-0 break-words'>
            <RecordLink
              className='text-primary'
              to={links.record(item.source.type, item.source.id)}
            >
              {typeWord(item.source.type, item.source.typeTitle, t)}{' '}
              <span className='whitespace-nowrap'>
                {item.source.number ?? ''}
              </span>
            </RecordLink>
          </dd>
          {party ? (
            <>
              <dt className='text-muted-foreground'>
                {t(
                  item.source.type.startsWith('purchase')
                    ? 'assignment.fields.supplier'
                    : 'assignment.fields.customer',
                )}
              </dt>
              <dd className='min-w-0 break-words'>{party}</dd>
            </>
          ) : null}
          {goods.main ? (
            <>
              <dt className='text-muted-foreground'>
                {t('assignment.fields.goods')}
              </dt>
              <dd className='min-w-0 break-words'>
                {goods.main}
                {goods.progress ? (
                  <span className='block text-muted-foreground'>
                    {goods.progress}
                  </span>
                ) : null}
              </dd>
            </>
          ) : null}
          {sourceDue ? (
            <>
              <dt className='text-muted-foreground'>
                {t('assignment.fields.sourceDue')}
              </dt>
              <dd>
                <time dateTime={sourceDue}>
                  {sourceDue.split('-').reverse().join('/')}
                </time>
              </dd>
            </>
          ) : null}
          {item.unit ? (
            <>
              <dt className='text-muted-foreground'>
                {t('assignment.fields.role')}
              </dt>
              <dd className='min-w-0 break-words'>{item.unit.title}</dd>
            </>
          ) : null}
          {item.assignee ? (
            <>
              <dt className='text-muted-foreground'>
                {t('assignment.fields.assignee')}
              </dt>
              <dd className='min-w-0 break-words'>{item.assignee.name}</dd>
            </>
          ) : null}
          <dt className='text-muted-foreground'>
            {t('assignment.fields.arrived')}
          </dt>
          <dd>
            <time dateTime={item.arrivedAt} title={momentText(item.arrivedAt)}>
              {relativeTime(item.arrivedAt, i18n.language)}
            </time>
          </dd>
          {item.dueAt &&
          (item.status === 'queued' || item.status === 'assigned') ? (
            <>
              <dt className='text-muted-foreground'>
                {t(
                  item.status === 'queued'
                    ? 'assignment.fields.dispatchDue'
                    : 'assignment.fields.workDue',
                )}
              </dt>
              <dd className='flex items-center gap-2'>
                <CalendarClock
                  className='size-4 text-muted-foreground'
                  aria-hidden
                />
                {/* Late shows in the date's own colour and a word, never only in colour (Odoo-style, research). */}
                <time
                  dateTime={item.dueAt}
                  className={cn(overdue && 'font-medium text-destructive')}
                >
                  {momentText(item.dueAt)}
                </time>
                {overdue ? (
                  <span className='text-destructive'>
                    {t('assignment.overdue')}
                  </span>
                ) : null}
              </dd>
            </>
          ) : null}
          {item.lineIds ? (
            <>
              <dt className='text-muted-foreground'>
                {t('assignment.fields.lines')}
              </dt>
              <dd className='min-w-0 break-words'>
                {t('assignment.linesList', {
                  lines: item.lines.map((line) => line.position).join(', '),
                })}
              </dd>
            </>
          ) : null}
        </dl>
        {item.note && item.status === 'queued' ? (
          <section className='grid gap-1 rounded-md bg-muted px-3 py-2 text-sm'>
            <span className='text-muted-foreground'>
              {t('assignment.fields.returnReason')}
            </span>
            <p className='whitespace-pre-wrap'>{item.note}</p>
          </section>
        ) : null}
      </div>
      <WorkActionBar
        item={item}
        createTo={links.create(item)}
        recordTo={links.record(item.source.type, item.source.id)}
        onChanged={() => {
          detail.reload();
          onChanged?.();
        }}
      />
    </div>
  );
}

function WorkActionBar({
  item,
  createTo,
  recordTo,
  onChanged,
}: {
  readonly item: WorkDetail;
  readonly createTo: string | undefined;
  readonly recordTo: string | undefined;
  readonly onChanged: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  // One operation key per click, reused by its retries: a retried work action runs once (submission.md; assignment.md).
  // Kept per item and its `updatedAt`: once the item changed, the outcome of an earlier action on it is known.
  const submissions = useSubmissions();
  const [returning, setReturning] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const { actions } = item;
  const { target } = workTitleParts(item, t);
  const any =
    actions.create ||
    actions.giveBack ||
    actions.dispatch ||
    actions.selfAssign ||
    actions.split ||
    actions.claim ||
    actions.takeBack;
  if (!any) return null;

  async function send(
    path: string,
    json: Record<string, unknown>,
    done: string,
  ): Promise<boolean> {
    setBusy(true);
    try {
      const sent = await submissions.run(
        item.id,
        item.updatedAt,
        { path, json },
        (key, signal) =>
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
      if (!sent) return false;
      toaster.show({ type: 'success', title: t(done) });
      onChanged();
      return true;
    } catch (error) {
      const refusal = workRefusal(error);
      toaster.show({
        type: 'error',
        title: t(
          isPendingSubmission(error) ? PENDING_SUBMISSION_MESSAGE : refusal.key,
        ),
      });
      // Someone was first ("đã có người nhận"), or the work moved on: show what it is now.
      if (refusal.reason === 'ITEM_TAKEN' || refusal.reason === 'ITEM_NOT_OPEN')
        onChanged();
      return false;
    } finally {
      setBusy(false);
    }
  }
  const touch = 'pointer-coarse:min-h-11';
  return (
    <div
      role='group'
      aria-label={t('assignment.actions.label')}
      // A phone: the main button takes its row, the others share the next by halves.
      className='sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] max-sm:grid max-sm:grid-cols-2 max-sm:[&>button:first-child]:col-span-2 max-sm:[&>button:last-of-type:nth-of-type(even)]:col-span-2'
    >
      {actions.create ? (
        <Button
          className={touch}
          disabled={busy}
          onClick={() => {
            const to = createTo ?? recordTo;
            if (to) void navigate(to);
          }}
        >
          <FilePlus2 aria-hidden />
          {t('assignment.actions.create', { target })}
        </Button>
      ) : null}
      {actions.claim ? (
        <Button
          className={touch}
          disabled={busy}
          onClick={() =>
            void send(`${itemPath(item.id)}/claim`, {}, 'assignment.done.claim')
          }
        >
          <Hand aria-hidden />
          {t('assignment.actions.claim')}
        </Button>
      ) : null}
      {actions.dispatch && item.unit ? (
        <Button
          variant={actions.create ? 'outline' : 'default'}
          className={touch}
          disabled={busy}
          onClick={() => setDispatching(true)}
        >
          <ArrowRightLeft aria-hidden />
          {t('assignment.actions.dispatch')}
        </Button>
      ) : null}
      {actions.selfAssign ? (
        <Button
          variant='outline'
          className={touch}
          disabled={busy}
          onClick={() =>
            void send(
              'work/items/selfAssign',
              { itemIds: [item.id] },
              'assignment.done.selfAssign',
            )
          }
        >
          <UserRoundCheck aria-hidden />
          {t('assignment.actions.selfAssign')}
        </Button>
      ) : null}
      {actions.split ? (
        <Button
          variant='outline'
          className={touch}
          disabled={busy}
          onClick={() => setSplitting(true)}
        >
          <Scissors aria-hidden />
          {t('assignment.actions.split')}
        </Button>
      ) : null}
      {actions.giveBack ? (
        <Button
          variant='outline'
          className={touch}
          disabled={busy}
          onClick={() => setReturning(true)}
        >
          <Undo2 aria-hidden />
          {t('assignment.actions.giveBack')}
        </Button>
      ) : null}
      {actions.takeBack ? (
        <Button
          variant='ghost'
          className={touch}
          disabled={busy}
          onClick={() =>
            void send(
              `${itemPath(item.id)}/takeBack`,
              {},
              'assignment.done.takeBack',
            )
          }
        >
          {t('assignment.actions.takeBack')}
        </Button>
      ) : null}
      <ReasonDialog
        open={returning}
        onOpenChange={setReturning}
        busy={busy}
        onSubmit={async (reason) => {
          if (
            await send(
              `${itemPath(item.id)}/return`,
              { reason },
              'assignment.done.giveBack',
            )
          )
            setReturning(false);
        }}
      />
      {item.unit ? (
        <DispatchDialog
          open={dispatching}
          onOpenChange={setDispatching}
          unitId={item.unit.id}
          itemIds={[item.id]}
          onDone={onChanged}
        />
      ) : null}
      <SplitDialog
        open={splitting}
        onOpenChange={setSplitting}
        lines={item.lines}
        busy={busy}
        onSubmit={async (lineIds) => {
          if (
            await send(
              `${itemPath(item.id)}/split`,
              { lineIds },
              'assignment.done.split',
            )
          )
            setSplitting(false);
        }}
      />
    </div>
  );
}

/** "Trả lại": the reason is required, as Linear's decline asks for one but here it must be given. */
function ReasonDialog({
  open,
  onOpenChange,
  busy,
  onSubmit,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly busy: boolean;
  readonly onSubmit: (reason: string) => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const empty = !reason.trim();
  return (
    <FormDialog
      open={open}
      onClose={() => {
        onOpenChange(false);
        setReason('');
        setTried(false);
      }}
      busy={busy}
      size='sm'
      header={
        <OverlayHeader
          lead={<TileLead icon={Undo2} tone='amber' />}
          title={t('assignment.giveBack.title')}
        />
      }
      footer={
        <OverlayFooter
          cleanText={t('assignment.giveBack.description')}
          primary={{
            label: t('assignment.actions.giveBack'),
            form: `${id}-form`,
            busy,
          }}
        />
      }
    >
      <form
        id={`${id}-form`}
        onSubmit={(event) => {
          event.preventDefault();
          setTried(true);
          if (!empty) void onSubmit(reason.trim());
        }}
      >
        <FormSection>
          <FormField
            id={id}
            label={t('assignment.giveBack.reason')}
            error={
              tried && empty
                ? t('assignment.errors.REASON_REQUIRED')
                : undefined
            }
          >
            <Textarea
              id={id}
              value={reason}
              maxLength={500}
              aria-invalid={(tried && empty) || undefined}
              aria-describedby={tried && empty ? `${id}-error` : undefined}
              onChange={(event) => setReason(event.target.value)}
            />
          </FormField>
        </FormSection>
      </form>
    </FormDialog>
  );
}

/** "Tách dòng": the lines picked become an item of their own; some, never all. Hàng chờ's actions open it too. */
export function SplitDialog({
  open,
  onOpenChange,
  lines,
  busy,
  onSubmit,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly lines: WorkDetail['lines'];
  readonly busy: boolean;
  readonly onSubmit: (lineIds: string[]) => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<readonly string[]>([]);
  const valid = picked.length > 0 && picked.length < lines.length;
  return (
    <FormDialog
      open={open}
      onClose={() => {
        onOpenChange(false);
        setPicked([]);
      }}
      busy={busy}
      size='sm'
      header={
        <OverlayHeader
          lead={<TileLead icon={Scissors} tone='blue' />}
          title={t('assignment.split.title')}
        />
      }
      footer={
        <OverlayFooter
          cleanText={
            picked.length === lines.length
              ? t('assignment.errors.LINES_INVALID')
              : t('assignment.split.picked', {
                  count: picked.length,
                  total: lines.length,
                })
          }
          primary={{
            label: t('assignment.actions.split'),
            disabled: !valid,
            busy,
            onClick: () => void onSubmit([...picked]),
          }}
        />
      }
    >
      <FormSection description={t('assignment.split.description')}>
        <ul className='grid gap-1' aria-label={t('assignment.fields.lines')}>
          {lines.map((line) => {
            const checked = picked.includes(line.id);
            return (
              <li key={line.id}>
                <label className='flex min-h-11 items-center gap-3 rounded-md px-2 hover:bg-hover md:min-h-9'>
                  <Checkbox
                    checked={checked}
                    onCheckedChange={(next) =>
                      setPicked((current) =>
                        next
                          ? [...current, line.id]
                          : current.filter((value) => value !== line.id),
                      )
                    }
                  />
                  <span className='text-sm'>
                    {t('assignment.split.line', { position: line.position })}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      </FormSection>
    </FormDialog>
  );
}
