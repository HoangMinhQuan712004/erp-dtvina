import { PHONE_SHEET } from '#lib/phone-sheet';
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { XIcon } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type ReactElement } from 'react';
import { cn } from 'cn';

import type { UnitIntake } from '#components/assignment/model';
import { SegmentedFilter } from '#components/list-detail';
import { PendingButton } from '#components/pending-button';
import { PersonAvatar } from '#components/person-avatar';
import { SearchHighlight } from '#components/search-highlight';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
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
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';
import { Textarea } from '#components/ui/textarea';
import { buildListPath, useListData } from '#hooks/use-list-data';

import { useUndoableChange } from '../permissions/undo-change.js';
import { SettingsError } from '../shared.js';
import type { UnitRoleChip } from './detail-parts.js';
import {
  orgErrorKey,
  pastedLines,
  TOUCH_BUTTONS,
  type OrgPosition,
  type OrgUnitRow,
  type PeoplePage,
  type ResolveAnswer,
} from './model.js';

type ApiClient = ReturnType<typeof useApiClient>;
type Seat = 'member' | OrgPosition;

/**
 * Writes a unit's named dispatchers, keeping its intake mode and its people as stored now, and returns who was named
 * that was not before. `next` gets the named dispatchers and the whole intake (its `dispatchers` include the head and
 * deputies, marked `default`). Chia tự động's people are sent back only while still members: someone removed since
 * would make the server refuse the whole write (400 `INTAKE_INVALID`).
 */
// eslint-disable-next-line react-refresh/only-export-components -- the members tab and this box write dispatchers alike
export async function updateDispatchers(
  api: ApiClient,
  unitId: string,
  next: (current: string[], intake: UnitIntake) => string[],
): Promise<string[]> {
  const path = `work/units/${encodeURIComponent(unitId)}/intake`;
  const { data } = await api.request<{ data: UnitIntake }>({ path });
  const current = data.dispatchers
    .filter((person) => !person.default)
    .map((person) => person.id);
  const members = new Set(data.members.map((person) => person.id));
  const dispatcherIds = [...new Set(next(current, data))];
  await api.request({
    path,
    method: 'PUT',
    json: {
      mode: data.mode,
      assigneeId: data.mode === 'direct' ? (data.assignee?.id ?? null) : null,
      autoMode: data.mode === 'auto' ? data.autoMode : null,
      dispatcherIds,
      autoAssigneeIds:
        data.mode === 'auto'
          ? data.autoAssignees
              .map((person) => person.id)
              .filter((id) => members.has(id))
          : [],
    },
  });
  return dispatcherIds.filter((id) => !current.includes(id));
}

interface Picked {
  readonly id: string;
  readonly name: string;
  readonly member: boolean;
}

const RESOLVE_DELAY_MS = 400;

/**
 * "Thêm người" (organization-ui.md, mục 5 "Hộp Thêm người"): pick people one by one (each a chip), or paste user names
 * or addresses one per line, which the server matches (`POST /org/members/resolve`, 200 lines) and reports the lines
 * it could not use. The same box sets the Vị trí (Thành viên, Trưởng, Phó, Điều phối) with "Cũng là thành viên"
 * ticked for a seat (decision 3), the job title, and whether this becomes their primary unit, naming who moves their
 * primary unit here. It replaces the old "add as member, make head, remove" detour: untick "Cũng là thành viên" for a
 * head who is not a member. One click saves; the toast offers Hoàn tác.
 */
export function AddPeopleDialog({
  unit,
  roles,
  onClose,
  onDone,
}: {
  readonly unit: OrgUnitRow;
  readonly roles?: readonly UnitRoleChip[];
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const change = useUndoableChange();
  const id = useId();
  const [mode, setMode] = useState<'pick' | 'paste'>('pick');
  const [seat, setSeat] = useState<Seat>('member');
  const [also, setAlso] = useState(true);
  const [title, setTitle] = useState('');
  const [primary, setPrimary] = useState(false);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  const [picked, setPicked] = useState<readonly Picked[]>([]);
  const [paste, setPaste] = useState('');
  const [resolved, setResolved] = useState<{
    readonly text: string;
    readonly answer?: ResolveAnswer;
    readonly error?: unknown;
  }>();
  // Kept with the people it was asked for, so a changed choice never shows another's answer.
  const [losingFor, setLosingFor] = useState<{
    readonly key: string;
    readonly rows: readonly {
      userId: string;
      unitId: string;
      title: string | null;
    }[];
  }>();
  // Who already dispatches here (head and deputies included), read when Điều phối is chosen.
  const [dispatchersNow, setDispatchersNow] = useState<readonly string[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  // The people were added but their seat refused: taken back again ('reverted'), or left in ('kept').
  const [partial, setPartial] = useState<'reverted' | 'kept'>();

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);
  // An emptied box (a pick clears it) closes the results at once rather than a pause later: the list collapsing to
  // the hint after the pause moved the centred dialog under the next tap ("Trưởng", "Cũng là thành viên").
  const searched = query.trim() === '' ? '' : debounced;
  const options = useListData<PeoplePage>(
    buildListPath('org/people', { q: searched, limit: 12 }),
    { active: mode === 'pick' && searched !== '' },
  );

  // The pasted lines go to the server after a pause; only the last answer counts.
  useEffect(() => {
    if (mode !== 'paste') return;
    const lines = pastedLines(paste);
    if (!lines.length) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void api
        .request<{ data: ResolveAnswer }>({
          path: 'org/members/resolve',
          method: 'POST',
          json: { lines: lines.slice(0, 200), unitId: unit.id },
          signal: controller.signal,
        })
        .then(
          (answer) => setResolved({ text: paste, answer: answer.data }),
          (failure: unknown) => {
            if (!controller.signal.aborted)
              setResolved({ text: paste, error: failure });
          },
        );
    }, RESOLVE_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [api, mode, paste, unit.id]);

  useEffect(() => {
    if (seat !== 'dispatcher') return;
    const controller = new AbortController();
    void api
      .request<{ data: UnitIntake }>({
        path: `work/units/${encodeURIComponent(unit.id)}/intake`,
        signal: controller.signal,
      })
      .then(
        (answer) =>
          setDispatchersNow(answer.data.dispatchers.map((person) => person.id)),
        () => {
          // Unknown: saving still names only who was not there, and Hoàn tác takes back only those.
          if (!controller.signal.aborted) setDispatchersNow([]);
        },
      );
    return () => controller.abort();
  }, [api, seat, unit.id]);

  const joins = seat === 'member' || also;
  const answer = resolved?.text === paste ? resolved.answer : undefined;
  const people = useMemo<readonly Picked[]>(() => {
    if (mode === 'pick') return picked;
    if (!answer) return [];
    return [
      ...answer.matched.map((row) => ({
        id: row.id,
        name: row.name,
        member: false,
      })),
      // Someone already a member can still take a seat.
      ...(seat === 'member'
        ? []
        : answer.alreadyMember.map((row) => ({
            id: row.id,
            name: row.name,
            member: true,
          }))),
    ];
  }, [answer, mode, picked, seat]);
  const joining = joins ? people.filter((person) => !person.member) : [];
  const joiningKey = joining.map((person) => person.id).join(',');

  // Who would move their primary unit here, said before saving (organization-ui.md: "kèm ghi chú").
  const losingKey = primary ? joiningKey : '';
  const losing =
    losingKey && losingFor?.key === losingKey ? losingFor.rows : [];
  useEffect(() => {
    if (!losingKey) return;
    const controller = new AbortController();
    void api
      .request<{
        data: { userId: string; unitId: string | null; title: string | null }[];
      }>({
        path: 'org/primaryUnits',
        query: { userIds: losingKey },
        signal: controller.signal,
      })
      .then(
        (answered) =>
          setLosingFor({
            key: losingKey,
            rows: answered.data
              .filter((row) => row.unitId !== null && row.unitId !== unit.id)
              .map((row) => ({
                userId: row.userId,
                unitId: row.unitId as string,
                title: row.title,
              })),
          }),
        () => setLosingFor({ key: losingKey, rows: [] }),
      );
    return () => controller.abort();
  }, [api, losingKey, unit.id]);

  const head = seat === 'head';
  const tooMany = head && people.length > 1;
  const replacing =
    head && unit.head && people[0] && people[0].id !== unit.head.id
      ? unit.head
      : null;
  // Someone already in the chosen seat is said so, not counted as seated, and left alone by Hoàn tác.
  const seatedAlready = (person: Picked) => {
    if (seat === 'head') return unit.head?.id === person.id;
    if (seat === 'deputy')
      return unit.deputies.some((deputy) => deputy.id === person.id);
    if (seat === 'dispatcher')
      return dispatchersNow?.includes(person.id) ?? false;
    return false;
  };
  const already = seat === 'member' ? [] : people.filter(seatedAlready);
  const seating =
    seat === 'member' ? [] : people.filter((person) => !seatedAlready(person));
  const nothing = seat !== 'member' && !seating.length;
  const ready =
    people.length > 0 &&
    !(seat === 'dispatcher' && dispatchersNow === undefined) &&
    !tooMany &&
    !(seat === 'member' && !joining.length) &&
    !(nothing && !joining.length);
  const names = (list: readonly Picked[]) =>
    list.map((person) => person.name).join(', ');

  const submit = async () => {
    if (!ready) return;
    const ids = seating.map((person) => person.id);
    const joinIds = joining.map((person) => person.id);
    const headBefore = unit.head?.id ?? null;
    const deputiesBefore = unit.deputies.map((person) => person.id);
    const lostPrimaries = losing;
    const position = t(`org.positions.names.${seat}`);
    // The dispatchers this save named; Hoàn tác removes these and nobody who held the seat before.
    let named: string[] = [];
    const leaders = async (headId: string | null, deputyIds: string[]) => {
      await api.request({
        path: `org/units/${encodeURIComponent(unit.id)}`,
        method: 'PATCH',
        json: { headId, deputyIds },
      });
    };
    const unjoin = async () => {
      if (joinIds.length)
        await api.request({
          path: `org/units/${encodeURIComponent(unit.id)}/members/remove`,
          method: 'POST',
          json: { userIds: joinIds },
        });
      for (const row of lostPrimaries)
        await api.request({
          path: `org/units/${encodeURIComponent(row.unitId)}/members/${encodeURIComponent(row.userId)}/primary`,
          method: 'PUT',
        });
    };
    const seatThem = async () => {
      if (seat === 'head' && ids[0])
        await leaders(
          ids[0],
          deputiesBefore.filter((deputy) => deputy !== ids[0]),
        );
      if (seat === 'deputy' && ids.length)
        await leaders(headBefore, [
          ...new Set([
            ...deputiesBefore,
            ...ids.filter((person) => person !== headBefore),
          ]),
        ]);
      if (seat === 'dispatcher' && ids.length)
        named = await updateDispatchers(api, unit.id, (current, intake) => [
          ...current,
          ...ids.filter(
            (person) => !intake.dispatchers.some((row) => row.id === person),
          ),
        ]);
    };
    setBusy(true);
    setError(undefined);
    setPartial(undefined);
    try {
      await change({
        apply: async () => {
          if (joinIds.length)
            await api.request({
              path: `org/units/${encodeURIComponent(unit.id)}/members`,
              method: 'POST',
              json: {
                userIds: joinIds,
                primary,
                ...(title.trim() ? { title: title.trim() } : {}),
              },
            });
          try {
            await seatThem();
          } catch (failure) {
            // The server has no one call for "add and seat": a refused seat takes the people back out, so a failed
            // save leaves nothing behind that no toast could undo.
            if (joinIds.length) {
              let reverted = true;
              try {
                await unjoin();
              } catch {
                reverted = false;
              }
              setPartial(reverted ? 'reverted' : 'kept');
              onDone();
            }
            throw failure;
          }
        },
        undo: async () => {
          if (seat === 'head' || seat === 'deputy')
            await leaders(headBefore, deputiesBefore);
          if (seat === 'dispatcher' && named.length)
            await updateDispatchers(api, unit.id, (current) =>
              current.filter((person) => !named.includes(person)),
            );
          await unjoin();
        },
        title:
          seat === 'head' && ids.length
            ? t('org.positions.headSet', {
                name: names(seating),
                unit: unit.title,
              })
            : seat === 'member' || !ids.length
              ? t('org.add.added', { count: joinIds.length, unit: unit.title })
              : t('org.add.seated', {
                  count: ids.length,
                  position,
                  unit: unit.title,
                }),
        description: already.length
          ? t('org.add.alreadySeated', { position, names: names(already) })
          : undefined,
        undone: t('org.membership.undone'),
        onDone,
        onUndoError: setError,
      });
      onClose();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  };

  const message = orgErrorKey(error);
  const hits = options.data?.data ?? [];
  const pickedIds = new Set(picked.map((person) => person.id));

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        className={cn(
          'flex max-h-[90dvh] flex-col sm:max-w-lg max-sm:max-h-[90dvh]',
          PHONE_SHEET,
          TOUCH_BUTTONS,
        )}
      >
        <DialogHeader>
          <DialogTitle>{t('org.add.title', { unit: unit.title })}</DialogTitle>
          <DialogDescription className='sr-only'>
            {t('org.add.description')}
          </DialogDescription>
        </DialogHeader>
        <div className='-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1'>
          {partial ? (
            <Alert variant='destructive' data-slot='seat-failed'>
              <AlertDescription>
                {partial === 'reverted'
                  ? t('org.add.seatFailedReverted')
                  : t('org.add.seatFailedKept', { names: names(joining) })}
              </AlertDescription>
            </Alert>
          ) : null}
          {message ? (
            <Alert variant='destructive'>
              <AlertDescription>{t(message)}</AlertDescription>
            </Alert>
          ) : (
            <SettingsError error={error} />
          )}
          <SegmentedFilter
            label={t('org.add.how')}
            value={mode}
            onChange={setMode}
            options={[
              { value: 'pick', label: t('org.add.pick') },
              { value: 'paste', label: t('org.add.paste') },
            ]}
          />
          {mode === 'pick' ? (
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor={`${id}-search`}>{t('org.add.people')}</Label>
              {picked.length ? (
                <ul
                  aria-label={t('org.add.chosen')}
                  className='flex flex-wrap gap-1'
                >
                  {picked.map((person) => (
                    <li
                      key={person.id}
                      className='inline-flex h-7 items-center gap-1 rounded-md border bg-muted pr-0.5 pl-1 text-sm'
                    >
                      <PersonAvatar
                        id={person.id}
                        name={person.name}
                        size={24}
                        decorative
                        className='size-5'
                      />
                      <span className='max-w-40 truncate'>{person.name}</span>
                      <Button
                        variant='ghost'
                        size='icon-xs'
                        aria-label={t('org.add.unpick', { name: person.name })}
                        title={t('org.add.unpick', { name: person.name })}
                        onClick={() =>
                          setPicked((old) =>
                            old.filter((row) => row.id !== person.id),
                          )
                        }
                      >
                        <XIcon />
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : null}
              <Input
                id={`${id}-search`}
                type='search'
                value={query}
                autoComplete='off'
                placeholder={
                  picked.length
                    ? t('org.add.searchMore')
                    : t('org.add.searchPlaceholder')
                }
                onChange={(event) => setQuery(event.target.value)}
              />
              {searched ? (
                <ul
                  aria-label={t('org.add.results')}
                  className='flex max-h-56 flex-col overflow-y-auto rounded-lg border p-1'
                >
                  {!options.data && !options.error ? (
                    <li className='px-2 py-1.5 text-sm text-muted-foreground'>
                      {t('org.picker.loading')}
                    </li>
                  ) : hits.length ? (
                    hits.map((person) => {
                      const here = person.units.some(
                        (row) => row.id === unit.id,
                      );
                      const off =
                        person.disabled ||
                        pickedIds.has(person.id) ||
                        (here && seat === 'member');
                      return (
                        <li key={person.id}>
                          <button
                            type='button'
                            disabled={off}
                            className='flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60 pointer-coarse:min-h-11'
                            onClick={() => {
                              setPicked((old) => [
                                ...old,
                                {
                                  id: person.id,
                                  name: person.name,
                                  member: here,
                                },
                              ]);
                              setQuery('');
                            }}
                          >
                            <PersonAvatar
                              id={person.id}
                              name={person.name}
                              size={24}
                              decorative
                            />
                            <span className='min-w-0 flex-1 truncate'>
                              <SearchHighlight
                                text={person.name}
                                query={searched}
                              />
                            </span>
                            <span className='shrink-0 truncate text-xs text-muted-foreground'>
                              {person.disabled
                                ? t('org.members.disabled')
                                : here
                                  ? t('org.add.here')
                                  : (person.primaryUnit?.title ??
                                    t('org.tree.personNoUnit'))}
                            </span>
                          </button>
                        </li>
                      );
                    })
                  ) : (
                    <li className='px-2 py-1.5 text-sm text-muted-foreground'>
                      {options.error
                        ? t('org.picker.failed')
                        : t('org.picker.empty')}
                    </li>
                  )}
                </ul>
              ) : (
                <p className='text-xs text-muted-foreground'>
                  {t('org.add.searchHint')}
                </p>
              )}
            </div>
          ) : (
            <div className='flex flex-col gap-1.5'>
              <Label htmlFor={`${id}-paste`}>{t('org.add.pasteLabel')}</Label>
              <Textarea
                id={`${id}-paste`}
                value={paste}
                rows={5}
                placeholder={t('org.add.pastePlaceholder')}
                onChange={(event) => setPaste(event.target.value)}
              />
              {pastedLines(paste).length > 200 ? (
                <p className='text-xs text-(--status-warning)'>
                  {t('org.add.pasteLimit')}
                </p>
              ) : null}
              {resolved?.text === paste && resolved.error ? (
                <SettingsError error={resolved.error} />
              ) : answer ? (
                <div
                  data-slot='paste-result'
                  className='flex flex-col gap-1 rounded-lg border bg-muted px-3 py-2 text-sm'
                >
                  <span>
                    {t('org.add.matched', { count: answer.matched.length })}
                  </span>
                  {answer.alreadyMember.length ? (
                    <span className='text-muted-foreground'>
                      {t('org.add.alreadyMember', {
                        count: answer.alreadyMember.length,
                        names: answer.alreadyMember
                          .map((row) => row.name)
                          .join(', '),
                      })}
                    </span>
                  ) : null}
                  {answer.duplicate.length ? (
                    <span className='text-muted-foreground'>
                      {t('org.add.duplicate', {
                        lines: answer.duplicate
                          .map((row) => row.line)
                          .join(', '),
                      })}
                    </span>
                  ) : null}
                  {answer.disabled.length ? (
                    <span className='text-(--status-warning)'>
                      {t('org.add.disabled', {
                        names: answer.disabled
                          .map((row) => row.name)
                          .join(', '),
                      })}
                    </span>
                  ) : null}
                  {answer.unknown.length ? (
                    <span className='text-(--status-warning)'>
                      {t('org.add.unknown', {
                        lines: answer.unknown.join(', '),
                      })}
                    </span>
                  ) : null}
                </div>
              ) : pastedLines(paste).length ? (
                <p className='text-xs text-muted-foreground'>
                  {t('org.add.resolving')}
                </p>
              ) : null}
            </div>
          )}

          <div className='flex flex-col gap-2'>
            <span className='text-sm font-medium'>
              {t('org.positions.column')}
            </span>
            <SegmentedFilter
              label={t('org.positions.column')}
              value={seat}
              onChange={(next) => {
                setSeat(next);
                // Decision 3: a seat starts with "Cũng là thành viên" ticked.
                setAlso(true);
              }}
              options={(
                ['member', 'head', 'deputy', 'dispatcher'] as const
              ).map((value) => ({
                value,
                label: t(`org.positions.names.${value}`),
              }))}
            />
            {seat !== 'member' ? (
              <div className='flex items-center gap-2'>
                <Checkbox
                  id={`${id}-also`}
                  checked={also}
                  onCheckedChange={(checked) => setAlso(checked === true)}
                />
                <Label htmlFor={`${id}-also`} className='font-normal'>
                  {t('org.add.also')}
                </Label>
              </div>
            ) : null}
            {tooMany ? (
              <p className='text-sm text-(--status-warning)'>
                {t('org.add.oneHead')}
              </p>
            ) : null}
            {already.length && people.length ? (
              <p
                data-slot='already-seated'
                className='text-sm text-muted-foreground'
              >
                {t('org.add.alreadySeated', {
                  position: t(`org.positions.names.${seat}`),
                  names: names(already),
                })}
              </p>
            ) : null}
            {replacing ? (
              <p
                data-slot='replace-head'
                className='text-sm text-(--status-warning)'
              >
                {t('org.add.replaceHead', { name: replacing.name })}
              </p>
            ) : null}
          </div>

          {joins ? (
            <>
              <div className='flex flex-col gap-1.5'>
                <Label htmlFor={`${id}-title`}>
                  {t('org.members.jobTitle')}
                  <span className='font-normal text-muted-foreground'>
                    {t('org.add.titleHint')}
                  </span>
                </Label>
                <Input
                  id={`${id}-title`}
                  value={title}
                  maxLength={100}
                  placeholder={t('org.members.titlePlaceholder')}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </div>
              <div className='flex flex-col gap-1'>
                <div className='flex items-center gap-2'>
                  <Checkbox
                    id={`${id}-primary`}
                    checked={primary}
                    onCheckedChange={(checked) => setPrimary(checked === true)}
                  />
                  <Label htmlFor={`${id}-primary`} className='font-normal'>
                    {t('org.members.asPrimary')}
                  </Label>
                </div>
                {losing.length ? (
                  <p
                    data-slot='primary-moves'
                    className='text-xs text-muted-foreground'
                  >
                    {t('org.add.primaryMoves', {
                      count: losing.length,
                      names: losing
                        .slice(0, 4)
                        .map((row) =>
                          t('org.add.primaryFrom', {
                            name:
                              people.find((person) => person.id === row.userId)
                                ?.name ?? row.userId,
                            unit: row.title ?? row.unitId,
                          }),
                        )
                        .join(', '),
                    })}
                  </p>
                ) : null}
              </div>
            </>
          ) : null}

          {roles?.length && joins ? (
            <p className='text-xs text-muted-foreground'>
              {t('org.add.roles', {
                roles: roles.map((role) => role.name).join(', '),
              })}
            </p>
          ) : null}
          {people.length && mode === 'paste' ? (
            <p className='flex flex-wrap items-center gap-1 text-xs'>
              {people.slice(0, 12).map((person) => (
                <StatusBadge key={person.id} tone='neutral' size='sm'>
                  {person.name}
                </StatusBadge>
              ))}
              {people.length > 12 ? (
                <span className='text-muted-foreground'>
                  +{people.length - 12}
                </span>
              ) : null}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant='outline' disabled={busy} onClick={onClose}>
            {t('settings.cancel')}
          </Button>
          <PendingButton
            busy={busy}
            disabled={!ready}
            onClick={() => void submit()}
          >
            {head
              ? t('org.add.submitHead')
              : seat === 'member'
                ? t('org.add.submit', { count: joining.length })
                : t('org.add.submitSeat', { count: people.length })}
          </PendingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
