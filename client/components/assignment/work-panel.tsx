import { useApiClient, useToaster } from '@nocobase/app-client';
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
import {
  useId,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link, useNavigate } from 'react-router';

import { documentTypeTone } from '#components/command-palette-model';
import { IconTile } from '#components/icon-tile';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#components/ui/dialog';
import { Label } from '#components/ui/label';
import { Skeleton } from '#components/ui/skeleton';
import { Textarea } from '#components/ui/textarea';
import { relativeTime } from '#extensions/nocobase-inbox/model';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  useSubmissions,
} from '#hooks/use-submissions';
import { resolveDocumentLinks, searchPagePath } from '#lib/document-links';
import { cn } from '#lib/utils';

import { useRouteAccess, useRouteTree } from '../../routing/route-context.js';
import { routeKey } from '../../routing/route-navigation.js';
import { DispatchDialog } from './dispatch-dialog.js';
import {
  itemPath,
  workRefusal,
  workTitleParts,
  type WorkDetail,
} from './model.js';

/** Where "Lập B" and the source's number lead: the module's create page and the record page, as the routes declare. */
function useWorkLinks(): {
  readonly create: (item: WorkDetail) => string | undefined;
  readonly record: (type: string, id: string, number: string | null) => string;
} {
  const routes = useRouteTree();
  const { denied } = useRouteAccess();
  const links = useMemo(
    () => resolveDocumentLinks(routes, denied, routeKey),
    [routes, denied],
  );
  return useMemo(
    () => ({
      // The create page reads `source` as "Tạo ▾" does, and `workItem` for the lines of a split item and for the
      // server to mark the item done (`workItemId`).
      create: (item) => {
        const path = links.creates.find(
          (entry) => entry.type === item.target.type,
        )?.path;
        return path
          ? `${path}?${new URLSearchParams({
              source: `${item.source.type}:${item.source.id}`,
              workItem: item.id,
            })}`
          : undefined;
      },
      record: (type, id, number) =>
        links.recordPath(type, id) ?? searchPagePath(number ?? id, type),
    }),
    [links],
  );
}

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
              {t('assignment.make', { target, source })}
            </h2>
            <div className='flex flex-wrap items-center gap-2'>
              {/* A work item's state is a grey label: it is not the document's status. */}
              <StatusBadge tone='neutral'>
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
        <dl className='grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[auto_1fr]'>
          <dt className='text-muted-foreground'>
            {t('assignment.fields.source')}
          </dt>
          <dd className='min-w-0 break-words'>
            <Link
              className='text-primary underline-offset-4 hover:underline'
              to={links.record(
                item.source.type,
                item.source.id,
                item.source.number,
              )}
            >
              {t(item.source.typeTitle, { defaultValue: item.source.type })}{' '}
              {item.source.number ?? ''}
            </Link>
          </dd>
          {item.unit ? (
            <>
              <dt className='text-muted-foreground'>
                {t('assignment.fields.unit')}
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
            <time
              dateTime={item.arrivedAt}
              title={new Date(item.arrivedAt).toLocaleString(i18n.language)}
            >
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
                  {new Date(item.dueAt).toLocaleString(i18n.language, {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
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
        recordTo={links.record(
          item.source.type,
          item.source.id,
          item.source.number,
        )}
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
  readonly recordTo: string;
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
      className='sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]'
    >
      {actions.create ? (
        <Button
          className={touch}
          disabled={busy}
          onClick={() => void navigate(createTo ?? recordTo)}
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
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setReason('');
          setTried(false);
        }
      }}
    >
      <DialogContent className='sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('assignment.giveBack.title')}</DialogTitle>
          <DialogDescription>
            {t('assignment.giveBack.description')}
          </DialogDescription>
        </DialogHeader>
        <form
          className='grid gap-3'
          onSubmit={(event) => {
            event.preventDefault();
            setTried(true);
            if (!empty) void onSubmit(reason.trim());
          }}
        >
          <div className='grid gap-1.5'>
            <Label htmlFor={id}>{t('assignment.giveBack.reason')}</Label>
            <Textarea
              id={id}
              value={reason}
              maxLength={500}
              aria-invalid={(tried && empty) || undefined}
              aria-describedby={tried && empty ? `${id}-error` : undefined}
              onChange={(event) => setReason(event.target.value)}
            />
            {tried && empty ? (
              <p
                id={`${id}-error`}
                role='alert'
                className='text-sm text-destructive'
              >
                {t('assignment.errors.REASON_REQUIRED')}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button
              type='button'
              variant='outline'
              onClick={() => onOpenChange(false)}
            >
              {t('assignment.cancel')}
            </Button>
            <Button type='submit' disabled={busy}>
              {t('assignment.actions.giveBack')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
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
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) setPicked([]);
      }}
    >
      <DialogContent className='max-h-[90dvh] overflow-y-auto sm:max-w-md'>
        <DialogHeader>
          <DialogTitle>{t('assignment.split.title')}</DialogTitle>
          <DialogDescription>
            {t('assignment.split.description')}
          </DialogDescription>
        </DialogHeader>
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
        <p className='text-sm text-muted-foreground' aria-live='polite'>
          {picked.length === lines.length
            ? t('assignment.errors.LINES_INVALID')
            : t('assignment.split.picked', {
                count: picked.length,
                total: lines.length,
              })}
        </p>
        <DialogFooter>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            {t('assignment.cancel')}
          </Button>
          <Button
            disabled={!valid || busy}
            onClick={() => void onSubmit([...picked])}
          >
            {t('assignment.actions.split')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
