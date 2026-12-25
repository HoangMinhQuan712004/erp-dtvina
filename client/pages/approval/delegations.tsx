import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowRight, CalendarRange, UserRoundCheck } from 'lucide-react';
import { useId, useMemo, useState, type ReactElement } from 'react';
import type { ColumnDef } from '@tanstack/react-table';

import { refusalOf } from '#components/approval/model';
import { DataTable, DataTableColumnHeader } from '#components/data-table';
import { EmptyState } from '#components/empty-state';
import {
  DrawerActions,
  FormDialog,
  FormDrawer,
  FormField,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { PersonAvatar } from '#components/person-avatar';
import { RowActions } from '#components/row-actions';
import { SegmentedButtons } from '#components/segmented-buttons';
import { StatusBadge } from '#components/status-badge';
import { Button } from '#components/ui/button';
import { Checkbox } from '#components/ui/checkbox';
import { Input } from '#components/ui/input';
import { Skeleton } from '#components/ui/skeleton';
import { useListData } from '#hooks/use-list-data';
import {
  isPendingSubmission,
  PENDING_SUBMISSION_MESSAGE,
  settleSubmission,
  useSubmissions,
} from '#hooks/use-submissions';
import { dayTimeText } from '#lib/day-text';

import { UserPicker } from '../settings/organization/user-picker.js';
import type { OrgPerson } from '../settings/organization/model.js';

export interface Delegation {
  readonly id: string;
  readonly fromUserId: string;
  readonly fromName: string | null;
  readonly toUserId: string;
  readonly toName: string | null;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly types: readonly string[] | null;
  /** The name of each of `types`, a locale key, in the same order. */
  readonly typeTitles?: readonly string[];
  readonly moveExisting: boolean;
  readonly state: 'scheduled' | 'active' | 'ended' | 'cancelled';
  readonly cancelledAt: string | null;
}

const STATE_TONE = {
  scheduled: 'info',
  active: 'success',
  ended: 'neutral',
  cancelled: 'neutral',
} as const;

/** `datetime-local` value of a date, in the viewer's time zone. */
function localInput(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Delegations as a list of cards (approval.md, "Uỷ quyền duyệt"): who hands their approvals to whom, from when to
 * when, for which types, and its state; a delegation not yet ended can be cancelled. The person's own list in the
 * Inbox and the administrator's tab both use it.
 */
export function DelegationList({
  path,
  cancelPath,
  showFrom,
  typeTitle,
  onChanged,
  emptyAction,
  asTable = false,
}: {
  /** The list to read, such as `approvals/delegations?includeEnded=true`. */
  readonly path: string;
  /** Where cancelling one posts, by id. */
  readonly cancelPath: (id: string) => string;
  /** Whether each card names who delegates: the administrator's list does, the person's own does not. */
  readonly showFrom: boolean;
  readonly typeTitle?: (type: string) => string;
  readonly onChanged?: () => void;
  readonly emptyAction?: ReactElement;
  /**
   * Draw the list as the application's `DataTable` (the administrator's list in Quy trình duyệt, which can be long and
   * is sorted and set by column) instead of cards (the person's own few, in the Inbox).
   */
  readonly asTable?: boolean;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const list = useListData<{ data: readonly Delegation[] }>(path, {
    keepPreviousData: true,
  });
  const [busy, setBusy] = useState<string | null>(null);
  // Ending one is a write under an operation key: a retry of the same click ends it once. One controller per
  // delegation, so a lost answer on one never holds back ending another.
  const submissions = useSubmissions();
  async function end(id: string): Promise<void> {
    setBusy(id);
    try {
      const path = cancelPath(id);
      const ended = await submissions.run(id, '', { path }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!ended) return;
      toaster.show({
        type: 'success',
        title: t('approval.delegation.cancelled'),
      });
      list.reload();
      onChanged?.();
    } catch (error) {
      toaster.show({
        type: 'error',
        title: t(
          isPendingSubmission(error)
            ? PENDING_SUBMISSION_MESSAGE
            : (refusalOf(error).key ?? 'approval.delegation.failed'),
        ),
      });
    } finally {
      setBusy(null);
    }
  }
  const items = list.data?.data ?? [];
  // The day as the app writes every day; the clock only when it says something (not midnight).
  const when = (value: string) =>
    dayTimeText(localInput(new Date(value))).replace(/ 00:00$/u, '');
  const typeNames = (item: Delegation): string =>
    (item.types ?? [])
      .map((type, index) => {
        const title = item.typeTitles?.[index] ?? type;
        return typeTitle?.(type) ?? t(title, { defaultValue: type });
      })
      .join(', ');
  const columns = useMemo<ColumnDef<Delegation>[]>(
    () => [
      ...(showFrom
        ? [
            {
              id: 'from',
              accessorFn: (item) => item.fromName ?? '',
              header: ({ column }) => (
                <DataTableColumnHeader
                  column={column}
                  title={t('approval.delegation.from')}
                />
              ),
              meta: {
                label: t('approval.delegation.from'),
                wrap: true,
                minWidth: 160,
              },
              enableHiding: false,
              cell: ({ row }) => (
                <span className='flex min-w-0 items-center gap-2 whitespace-normal'>
                  <PersonAvatar
                    id={row.original.fromUserId}
                    name={row.original.fromName}
                    size={24}
                    decorative
                  />
                  <span className='font-medium wrap-anywhere'>
                    {row.original.fromName ?? t('approval.progress.someone')}
                  </span>
                </span>
              ),
            } satisfies ColumnDef<Delegation>,
          ]
        : []),
      {
        id: 'to',
        accessorFn: (item) => item.toName ?? '',
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('approval.delegation.toPerson')}
          />
        ),
        meta: {
          label: t('approval.delegation.toPerson'),
          wrap: true,
          minWidth: 160,
        },
        enableHiding: showFrom,
        cell: ({ row }) => (
          <span className='flex min-w-0 items-center gap-2 whitespace-normal'>
            <PersonAvatar
              id={row.original.toUserId}
              name={row.original.toName}
              size={24}
              decorative
            />
            <span className='font-medium wrap-anywhere'>
              {row.original.toName ?? t('approval.progress.someone')}
            </span>
          </span>
        ),
      },
      {
        id: 'period',
        accessorFn: (item) => item.startsAt,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('approval.delegation.sectionPeriod')}
          />
        ),
        meta: {
          label: t('approval.delegation.sectionPeriod'),
          wrap: true,
          minWidth: 200,
        },
        cell: ({ row }) => (
          <span className='whitespace-normal'>
            {t('approval.delegation.period', {
              from: when(row.original.startsAt),
              to: when(row.original.endsAt),
            })}
          </span>
        ),
      },
      {
        id: 'scope',
        accessorFn: (item) => (item.types ?? []).join(', '),
        header: t('approval.delegation.sectionScope'),
        meta: {
          label: t('approval.delegation.sectionScope'),
          wrap: true,
          minWidth: 180,
          fitWidth: 240,
        },
        enableSorting: false,
        cell: ({ row }) => (
          <span className='text-muted-foreground whitespace-normal wrap-anywhere'>
            {row.original.types?.length
              ? t('approval.delegation.onlyTypes', {
                  types: typeNames(row.original),
                })
              : t('approval.delegation.allTypes')}
            {row.original.moveExisting
              ? ` ${t('approval.delegation.movesExisting')}`
              : ''}
          </span>
        ),
      },
      {
        id: 'state',
        accessorFn: (item) => item.state,
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title={t('approval.delegation.stateColumn')}
          />
        ),
        meta: { label: t('approval.delegation.stateColumn'), fitWidth: 120 },
        cell: ({ row }) => (
          <StatusBadge tone={STATE_TONE[row.original.state]} size='sm'>
            {t(`approval.delegation.state.${row.original.state}`)}
          </StatusBadge>
        ),
      },
      {
        id: 'actions',
        header: '',
        enableHiding: false,
        enableSorting: false,
        meta: { label: '' },
        cell: ({ row }) => (
          <RowActions
            label={t('approval.delegation.rowActions', {
              name: row.original.toName ?? t('approval.progress.someone'),
            })}
            actions={[
              (row.original.state === 'scheduled' ||
                row.original.state === 'active') && {
                key: 'cancel',
                label: t('approval.delegation.cancel'),
                destructive: true,
                disabled: busy !== null,
                onClick: () => void end(row.original.id),
              },
            ]}
          />
        ),
      },
    ],
    // eslint-disable-next-line @eslint-react/exhaustive-deps, react-hooks/exhaustive-deps -- `end` and `when` only close over state that already re-renders the list.
    [t, i18n.language, showFrom, typeTitle, busy],
  );
  if (list.error && !list.data)
    return (
      <p role='alert' className='text-sm text-destructive'>
        {t('approval.delegation.failed')}
      </p>
    );
  if (!list.data)
    return (
      <div className='grid gap-2' aria-busy='true'>
        <Skeleton className='h-20 w-full' />
        <Skeleton className='h-20 w-full' />
      </div>
    );
  if (!items.length)
    return (
      <EmptyState
        icon={UserRoundCheck}
        tone='lime'
        title={t('approval.delegation.emptyTitle')}
        description={t('approval.delegation.emptyDescription')}
        action={emptyAction}
      />
    );
  if (asTable)
    return (
      <DataTable<Delegation>
        tableId='settings.process.delegations'
        columns={columns}
        data={items}
        getRowId={(item) => item.id}
        pagination={false}
        renderCard={(row) => (
          <div className='bg-card flex min-h-11 flex-col gap-1 rounded-lg border px-3 py-2 text-[13px]'>
            <span className='flex flex-wrap items-center justify-between gap-2'>
              <span className='font-medium wrap-anywhere'>
                {row.original.fromName
                  ? `${row.original.fromName} ${t('approval.delegation.to')} `
                  : ''}
                {row.original.toName ?? t('approval.progress.someone')}
              </span>
              <StatusBadge tone={STATE_TONE[row.original.state]} size='sm'>
                {t(`approval.delegation.state.${row.original.state}`)}
              </StatusBadge>
            </span>
            <span className='text-muted-foreground'>
              {t('approval.delegation.period', {
                from: when(row.original.startsAt),
                to: when(row.original.endsAt),
              })}
            </span>
          </div>
        )}
      />
    );
  return (
    <ul className='grid gap-2'>
      {items.map((item) => (
        <li
          key={item.id}
          className='grid gap-3 rounded-lg border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center'
        >
          <div className='grid min-w-0 gap-2'>
            <div className='flex min-w-0 flex-wrap items-center gap-2'>
              {showFrom ? (
                <>
                  <PersonAvatar
                    id={item.fromUserId}
                    name={item.fromName}
                    size={24}
                    decorative
                  />
                  <span className='min-w-0 text-sm font-medium break-words'>
                    {item.fromName ?? t('approval.progress.someone')}
                  </span>
                  <ArrowRight
                    className='size-4 text-muted-foreground'
                    aria-label={t('approval.delegation.to')}
                  />
                </>
              ) : (
                // It opens the line, so it starts with a capital.
                <span className='inline-block text-sm text-muted-foreground first-letter:uppercase'>
                  {t('approval.delegation.to')}
                </span>
              )}
              <PersonAvatar
                id={item.toUserId}
                name={item.toName}
                size={24}
                decorative
              />
              <span className='min-w-0 text-sm font-medium break-words'>
                {item.toName ?? t('approval.progress.someone')}
              </span>
              <StatusBadge tone={STATE_TONE[item.state]} size='sm'>
                {t(`approval.delegation.state.${item.state}`)}
              </StatusBadge>
            </div>
            <p className='flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground'>
              <CalendarRange className='size-4' aria-hidden />
              <span>
                {t('approval.delegation.period', {
                  from: when(item.startsAt),
                  to: when(item.endsAt),
                })}
              </span>
            </p>
            <p className='text-sm text-muted-foreground'>
              {item.types?.length
                ? t('approval.delegation.onlyTypes', {
                    types: typeNames(item),
                  })
                : t('approval.delegation.allTypes')}
              {item.moveExisting
                ? ` ${t('approval.delegation.movesExisting')}`
                : ''}
            </p>
          </div>
          {item.state === 'scheduled' || item.state === 'active' ? (
            <Button
              variant='outline'
              className='pointer-coarse:min-h-11'
              disabled={busy !== null}
              onClick={() => void end(item.id)}
            >
              {t('approval.delegation.cancel')}
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * Setting a delegation: to whom, from when to when, which types (all by default), and whether the tasks already
 * waiting move too. `admin` adds who delegates, for the administrator setting one on someone's behalf.
 */
export function DelegationDialog({
  open,
  onOpenChange,
  path,
  admin = false,
  types,
  onSaved,
  drawer = false,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /**
   * Opens as a drawer in the common frame (`FormDrawer`, docs/design/lam-lai-5-module.md) instead of a dialog, with no
   * section titles and no help lines. Quy trình duyệt › Uỷ quyền uses it; the Inbox keeps the dialog.
   */
  readonly drawer?: boolean;
  /** Where it posts: the person's own or the administrator's. */
  readonly path: string;
  readonly admin?: boolean;
  /** The types it may be limited to, with their titles; no choice when left out. */
  readonly types?: readonly { readonly key: string; readonly title: string }[];
  readonly onSaved: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const formId = useId();
  const fromId = useId();
  const toId = useId();
  const startId = useId();
  const endId = useId();
  const moveId = useId();
  const [from, setFrom] = useState<OrgPerson[]>([]);
  const [to, setTo] = useState<OrgPerson[]>([]);
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [chosenTypes, setChosenTypes] = useState<string[]>([]);
  const [moveExisting, setMoveExisting] = useState(false);
  // The drawer asks for a length of time first and the exact times only on "Khác"; the types only on "Chọn loại"
  // (docs/design/vong-2-danh-so-quy-trinh.md).
  const [span, setSpan] = useState<'3' | '7' | '14' | '30' | 'custom'>('7');
  const [someTypes, setSomeTypes] = useState(false);
  const [tried, setTried] = useState(false);
  // One delegation per click, under an operation key that a retry of the same input reuses.
  const submission = useSubmission();
  const busy = submission.submitting;
  const [error, setError] = useState<string | null>(null);

  function reset(): void {
    const now = new Date();
    // From this minute: someone leaving now hands over what arrives now, not in five minutes.
    now.setSeconds(0, 0);
    const later = new Date(now);
    later.setDate(later.getDate() + 7);
    setFrom([]);
    setTo([]);
    setStartsAt(localInput(now));
    setEndsAt(localInput(later));
    setChosenTypes([]);
    setMoveExisting(false);
    setSpan('7');
    setSomeTypes(false);
    setTried(false);
    setError(null);
  }

  const start = startsAt ? new Date(startsAt) : null;
  const end = endsAt ? new Date(endsAt) : null;
  const problems = {
    from: admin && from.length === 0,
    to: to.length === 0,
    period: !start || !end || end.getTime() <= start.getTime(),
  };
  const invalid = problems.from || problems.to || problems.period;
  // Every opening starts afresh, whoever opens it.
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) reset();
  }

  const pickSpan = (next: '3' | '7' | '14' | '30' | 'custom'): void => {
    setSpan(next);
    if (next === 'custom') return;
    const first = new Date();
    first.setSeconds(0, 0);
    const last = new Date(first);
    last.setDate(last.getDate() + Number(next));
    setStartsAt(localInput(first));
    setEndsAt(localInput(last));
  };

  const form = (
    <form
      id={formId}
      className='flex flex-col gap-5'
      onSubmit={(event) =>
        void (async () => {
          event.preventDefault();
          setTried(true);
          if (invalid || !start || !end) return;
          setError(null);
          try {
            const json = {
              ...(admin ? { fromUserId: from[0].id } : {}),
              toUserId: to[0].id,
              startsAt: start.toISOString(),
              endsAt: end.toISOString(),
              types: chosenTypes.length ? chosenTypes : null,
              moveExisting,
            };
            const saved = await submission.run(
              { path, json },
              (key, signal, input) =>
                api
                  .request({
                    path: input.path,
                    method: 'POST',
                    json: input.json,
                    headers: { 'Idempotency-Key': key },
                    signal,
                  })
                  .then(() => true),
            );
            if (!saved) return;
            toaster.show({
              type: 'success',
              title: t('approval.delegation.saved'),
            });
            onSaved();
            onOpenChange(false);
          } catch (failure) {
            settleSubmission(submission, failure);
            setError(
              t(
                isPendingSubmission(failure)
                  ? PENDING_SUBMISSION_MESSAGE
                  : (refusalOf(failure).key ?? 'approval.delegation.failed'),
              ),
            );
          }
        })()
      }
    >
      <FormSection
        title={drawer ? undefined : t('approval.delegation.sectionWho')}
      >
        {admin ? (
          <FormField
            id={fromId}
            label={t('approval.delegation.from')}
            error={
              tried && problems.from ? (
                <>{t('approval.decide.pickSomeone')}</>
              ) : undefined
            }
          >
            <UserPicker
              id={fromId}
              label={t('approval.delegation.from')}
              value={from}
              onChange={(next) => setFrom(next.slice(-1))}
              source='approvals/userOptions'
              invalid={tried && problems.from}
            />
          </FormField>
        ) : null}
        <FormField
          id={toId}
          label={t('approval.delegation.toPerson')}
          error={
            tried && problems.to ? (
              <>{t('approval.decide.pickSomeone')}</>
            ) : undefined
          }
        >
          <UserPicker
            id={toId}
            label={t('approval.delegation.toPerson')}
            value={to}
            onChange={(next) => setTo(next.slice(-1))}
            source='approvals/userOptions'
            exclude={from.map((person) => person.id)}
            invalid={tried && problems.to}
          />
        </FormField>
      </FormSection>
      {drawer ? (
        <div className='grid gap-2'>
          <span className='text-sm font-medium'>
            {t('approval.delegation.span')}
          </span>
          <SegmentedButtons
            value={span}
            ariaLabel={t('approval.delegation.span')}
            options={[
              {
                value: '3',
                label: '3',
              },
              {
                value: '7',
                label: '7',
              },
              {
                value: '14',
                label: '14',
              },
              {
                value: '30',
                label: '30',
              },
              {
                value: 'custom',
                label: (
                  <span className='whitespace-nowrap'>
                    {t('approval.delegation.otherSpan')}
                  </span>
                ),
              },
            ]}
            onChange={pickSpan}
          />
          {tried && problems.period && span !== 'custom' ? (
            <p role='alert' className='text-sm text-destructive'>
              {t('approval.delegation.periodInvalid')}
            </p>
          ) : null}
        </div>
      ) : null}
      {drawer && span !== 'custom' ? null : (
        <FormSection
          title={drawer ? undefined : t('approval.delegation.sectionPeriod')}
          columns={2}
        >
          <FormField id={startId} label={t('approval.delegation.startsAt')}>
            <Input
              id={startId}
              type='datetime-local'
              value={startsAt}
              onChange={(event) => setStartsAt(event.target.value)}
              className='pointer-coarse:min-h-11'
            />
          </FormField>
          <FormField
            id={endId}
            label={t('approval.delegation.endsAt')}
            error={
              tried && problems.period ? (
                <>{t('approval.delegation.periodInvalid')}</>
              ) : undefined
            }
          >
            <Input
              id={endId}
              type='datetime-local'
              value={endsAt}
              onChange={(event) => setEndsAt(event.target.value)}
              aria-invalid={tried && problems.period}
              className='pointer-coarse:min-h-11'
            />
          </FormField>
        </FormSection>
      )}
      <FormSection
        title={drawer ? undefined : t('approval.delegation.sectionScope')}
      >
        {types?.length ? (
          <fieldset className='grid gap-2'>
            <legend className='mb-1 text-sm font-medium'>
              {t('approval.delegation.types')}
            </legend>
            {drawer ? (
              <SegmentedButtons
                value={someTypes ? 'some' : 'all'}
                ariaLabel={t('approval.delegation.types')}
                options={[
                  {
                    value: 'all',
                    label: t('approval.delegation.allTypesChoice'),
                  },
                  { value: 'some', label: t('approval.delegation.someTypes') },
                ]}
                onChange={(next) => {
                  setSomeTypes(next === 'some');
                  if (next === 'all') setChosenTypes([]);
                }}
              />
            ) : null}
            {drawer ? null : (
              <p className='text-sm text-muted-foreground'>
                {t('approval.delegation.typesHint')}
              </p>
            )}
            <div
              className={
                drawer && !someTypes ? 'hidden' : 'grid gap-1 sm:grid-cols-2'
              }
            >
              {types.map((type) => {
                const id = `${formId}-type-${type.key}`;
                return (
                  <label
                    key={type.key}
                    htmlFor={id}
                    className='flex min-h-11 items-center gap-2 text-sm'
                  >
                    <Checkbox
                      id={id}
                      checked={chosenTypes.includes(type.key)}
                      onCheckedChange={(checked) =>
                        setChosenTypes((old) =>
                          checked
                            ? [...old, type.key]
                            : old.filter((key) => key !== type.key),
                        )
                      }
                    />
                    <span className='min-w-0 break-words'>{type.title}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        ) : null}
        <label
          htmlFor={moveId}
          className='flex min-h-11 items-start gap-2 text-sm'
        >
          <Checkbox
            id={moveId}
            checked={moveExisting}
            onCheckedChange={(checked) => setMoveExisting(checked === true)}
            className='mt-0.5'
          />
          <span className='grid gap-0.5'>
            <span>{t('approval.delegation.moveExisting')}</span>
            {drawer ? null : (
              <span className='text-muted-foreground'>
                {t('approval.delegation.moveExistingHint')}
              </span>
            )}
          </span>
        </label>
        {error && !drawer ? (
          <p role='alert' className='text-sm text-destructive'>
            {error}
          </p>
        ) : null}
      </FormSection>
    </form>
  );

  if (drawer)
    return (
      <FormDrawer
        open={open}
        onClose={() => onOpenChange(false)}
        busy={busy}
        title={t(
          admin
            ? 'approval.delegation.newForTitle'
            : 'approval.delegation.newTitle',
        )}
        dirty={
          from.length > 0 ||
          to.length > 0 ||
          chosenTypes.length > 0 ||
          moveExisting
        }
        footer={
          <DrawerActions
            primary={t('approval.delegation.create')}
            form={formId}
            busy={busy}
            error={error}
          />
        }
      >
        {form}
      </FormDrawer>
    );
  return (
    <FormDialog
      open={open}
      onClose={() => onOpenChange(false)}
      busy={busy}
      size='lg'
      dirty={
        from.length > 0 ||
        to.length > 0 ||
        chosenTypes.length > 0 ||
        moveExisting
      }
      header={
        <OverlayHeader
          lead={<TileLead icon={UserRoundCheck} tone='violet' />}
          eyebrow={t('approval.delegation.eyebrow')}
          title={t(
            admin
              ? 'approval.delegation.newForTitle'
              : 'approval.delegation.newTitle',
          )}
        />
      }
      footer={
        <OverlayFooter
          cleanText={t('approval.delegation.newHint')}
          primary={{
            label: t('approval.delegation.create'),
            form: formId,
            busy,
          }}
        />
      }
    >
      {form}
    </FormDialog>
  );
}
