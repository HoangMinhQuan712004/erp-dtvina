import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ArrowRight, CalendarRange, UserRoundCheck } from 'lucide-react';
import { useId, useState, type ReactElement } from 'react';

import { refusalOf } from '#components/approval/model';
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
  const items = list.data.data;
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
  const when = (value: string) =>
    new Date(value).toLocaleString(i18n.language, {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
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
                <span className='text-sm text-muted-foreground'>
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
                    types: item.types
                      .map((type) => typeTitle?.(type) ?? type)
                      .join(', '),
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
              onClick={() =>
                void (async () => {
                  setBusy(item.id);
                  try {
                    const path = cancelPath(item.id);
                    const ended = await submissions.run(
                      item.id,
                      '',
                      { path },
                      (key, signal) =>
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
                          : (refusalOf(error).key ??
                              'approval.delegation.failed'),
                      ),
                    });
                  } finally {
                    setBusy(null);
                  }
                })()
              }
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
    now.setSeconds(0, 0);
    now.setMinutes(now.getMinutes() + 5);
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
    first.setMinutes(first.getMinutes() + 5);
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
