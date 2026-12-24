/**
 * "Cho X nghỉ" (mock `mo-cho-nghi`, `fullEntry` off): one dialog that names who takes over each thing the person leaves
 * behind, then locks the account. One call (`POST erp/users/:userId/lock`) saves the new unit heads, the disable and
 * the handover of work together, then moves the waiting approvals.
 */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Lock } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactElement,
} from 'react';

import { FormDialog, OverlayFooter } from '#components/overlay';
import { OverlayHeader, PersonLead } from '#components/overlay/overlay-header';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import { buildListPath } from '#hooks/use-list-data';

import { useSettingsData } from '../hooks.js';
import type { MemberPage, OrgUnitRow } from '../organization/model.js';
import { SettingsError } from '../shared.js';
import type { OrgUserUnits } from './model.js';

interface Preview {
  readonly approvals: {
    readonly total: number;
    readonly destinations: readonly {
      readonly user: { readonly id: string; readonly name: string } | null;
    }[];
  };
  readonly work: {
    readonly assigned: number;
    readonly units: readonly { readonly title: string | null }[];
    readonly kinds: readonly {
      readonly stepId: string;
      readonly title: string | null;
      readonly count: number;
    }[];
    /** Who could be given at least one of the items. */
    readonly eligible: readonly Person[];
  };
}

interface Person {
  readonly id: string;
  readonly name: string;
}

/** "Nobody named": the rule the lock already follows. */
const NONE = 'none';

function PersonSelect({
  label,
  value,
  people,
  none,
  onChange,
}: {
  readonly label: string;
  readonly value: string;
  readonly people: readonly Person[];
  readonly none: string;
  readonly onChange: (next: string) => void;
}): ReactElement {
  const items = [
    ...people.map((person) => ({ value: person.id, label: person.name })),
    { value: NONE, label: none },
  ];
  return (
    <Select
      items={items}
      value={value}
      onValueChange={(next) => next && onChange(String(next))}
    >
      <SelectTrigger aria-label={label} className='w-full sm:w-52'>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function Row({
  title,
  note,
  children,
}: {
  readonly title: string;
  readonly note: string;
  readonly children: ReactElement;
}): ReactElement {
  return (
    <div className='flex flex-col gap-2 border-t py-3 sm:flex-row sm:items-center sm:justify-between'>
      <div className='min-w-0'>
        <p className='text-sm font-semibold'>{title}</p>
        <p className='text-xs text-muted-foreground'>{note}</p>
      </div>
      {children}
    </div>
  );
}

interface Choice {
  readonly ready: boolean;
  readonly nothing: boolean;
  /** What `POST …/lock` takes: the new heads, who takes the work, who takes the approvals. */
  readonly query: Readonly<Record<string, string>>;
}

/** What one leaving person holds, each with who takes it over. */
function PersonLeave({
  user,
  leaving,
  named,
  onChoice,
}: {
  readonly user: Person;
  /** Everyone leaving in this dialog. */
  readonly leaving: ReadonlySet<string>;
  /** Several people: each block is headed by its person. */
  readonly named: boolean;
  readonly onChoice: (id: string, choice: Choice) => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const canOrg = useCan({
    resource: { type: 'settings', id: 'org.units' },
    action: 'update',
  }).can;
  const preview = useSettingsData<{ data: Preview }>(
    buildListPath('erp/settingsFigures/lockPreview', { userId: user.id }),
    true,
  );
  const sessions = useSettingsData<{ data: readonly unknown[] }>(
    `erp/users/${encodeURIComponent(user.id)}/sessions`,
    true,
  );
  const units = useSettingsData<{ data: readonly OrgUnitRow[] }>(
    'org/units',
    true,
  );
  const mine = useSettingsData<{ data: OrgUserUnits }>(
    `org/users/${encodeURIComponent(user.id)}`,
    true,
  );
  const headed = (units.data?.data ?? []).filter(
    (unit) => unit.effective && unit.head?.id === user.id,
  );
  const unitIds = [
    ...new Set([
      ...(mine.data?.data.units ?? []).map((unit) => unit.id),
      ...headed.map((unit) => unit.id),
    ]),
  ];
  const wanted = unitIds.join(',');
  const [members, setMembers] = useState<ReadonlyMap<string, Person[]>>();
  const [failed, setFailed] = useState<unknown>();
  const known = Boolean(units.data && mine.data);
  useEffect(() => {
    if (!known) return;
    let live = true;
    void Promise.all(
      wanted
        .split(',')
        .filter(Boolean)
        .map(async (id) => {
          const page = await api.request<MemberPage>({
            path: `org/units/${encodeURIComponent(id)}/members?limit=100`,
          });
          return [
            id,
            page.data.filter((row) => !leaving.has(row.id) && !row.disabled),
          ] as const;
        }),
    )
      .then((rows) => {
        if (live) setMembers(new Map(rows));
      })
      .catch((next: unknown) => {
        if (live) setFailed(next);
      });
    return () => {
      live = false;
    };
  }, [api, known, leaving, user.id, wanted]);

  const [picked, setPicked] = useState<Readonly<Record<string, string>>>({});
  const word = (key: string, values?: Record<string, unknown>): string =>
    String(t(`shortForms.handover.${key}`, values));

  const plan = preview.data?.data;
  const everyone = [
    ...new Map(
      [...(members?.values() ?? [])]
        .flat()
        .map((person) => [person.id, person]),
    ).values(),
  ];
  // A unit's own name may start with the word "Phòng" or "Tổ" already: the label says it once.
  const headOf = (title: string): string => {
    const team = /^tổ\s+/iu;
    return team.test(title)
      ? word('headTeam', { unit: title.replace(team, '') })
      : word('head', { unit: title.replace(/^phòng\s+/iu, '') });
  };
  const successorOf = (unit: OrgUnitRow): string => {
    const chosen = picked[unit.id];
    if (chosen) return chosen;
    const people = members?.get(unit.id) ?? [];
    const deputy = unit.deputies.find((row) =>
      people.some((person) => person.id === row.id),
    );
    return deputy?.id ?? people[0]?.id ?? NONE;
  };
  const firstSuccessor = headed.length ? successorOf(headed[0]) : NONE;
  const takers = (plan?.work.eligible ?? []).filter(
    (person) => !leaving.has(person.id),
  );
  const workTo =
    picked.work ??
    (takers.some((person) => person.id === firstSuccessor)
      ? firstSuccessor
      : (takers[0]?.id ?? NONE));
  const planned = plan?.approvals.destinations.find(
    (row) => row.user && !leaving.has(row.user.id),
  )?.user;
  const approvalsTo =
    picked.approvals ??
    planned?.id ??
    (firstSuccessor !== NONE ? firstSuccessor : NONE);
  const approvers =
    planned && !everyone.some((person) => person.id === planned.id)
      ? [planned, ...everyone]
      : everyone;
  const pick = (key: string) => (next: string) =>
    setPicked((old) => ({ ...old, [key]: next }));
  const loading = !plan || !members;
  const nothing = Boolean(
    plan &&
    !plan.approvals.total &&
    !plan.work.assigned &&
    !(canOrg && headed.length),
  );

  const query: Record<string, string> = {};
  if (plan?.approvals.total && approvalsTo !== NONE)
    query.approvalsTo = approvalsTo;
  if (plan?.work.assigned && workTo !== NONE) query.workTo = workTo;
  // The new heads travel with the lock: the server saves them with the disable and the handover, or nothing.
  const heads =
    canOrg && members
      ? headed
          .map((unit) => [unit.id, successorOf(unit)])
          .filter(([, next]) => next !== NONE)
          .map((pair) => pair.join(':'))
      : [];
  if (heads.length) query.heads = heads.join(',');
  const said = JSON.stringify({ ready: !loading, nothing, query });
  useEffect(() => {
    onChoice(user.id, JSON.parse(said) as Choice);
  }, [onChoice, said, user.id]);
  const problem = failed ?? preview.error;

  return (
    <section aria-label={user.name} className='flex flex-col gap-2'>
      {named ? <h3 className='text-14 font-bold'>{user.name}</h3> : null}
      {loading && !problem ? (
        <p className='text-sm text-muted-foreground'>{word('checking')}</p>
      ) : null}
      {!loading && !nothing ? (
        <div className='flex flex-col'>
          <p className='pb-2 text-sm font-semibold'>{word('who')}</p>
          {canOrg
            ? headed.map((unit) => (
                <Row
                  key={unit.id}
                  title={headOf(unit.title)}
                  note={word('headNote')}
                >
                  <PersonSelect
                    label={headOf(unit.title)}
                    value={successorOf(unit)}
                    people={members.get(unit.id) ?? []}
                    none={word('leaveEmpty')}
                    onChange={pick(unit.id)}
                  />
                </Row>
              ))
            : null}
          {plan.work.assigned ? (
            <Row
              title={word('work', { count: plan.work.assigned })}
              note={[
                plan.work.kinds
                  .map((kind) =>
                    kind.title
                      ? `${String(t(kind.title, { defaultValue: kind.title }))} ${kind.count}`
                      : String(kind.count),
                  )
                  .join(', '),
                plan.work.units
                  .map((unit) => unit.title)
                  .filter(Boolean)
                  .join(', '),
              ]
                .filter(Boolean)
                .join('. ')}
            >
              <PersonSelect
                label={word('work', { count: plan.work.assigned })}
                value={workTo}
                people={takers}
                none={word('toQueue')}
                onChange={pick('work')}
              />
            </Row>
          ) : null}
          {plan.approvals.total ? (
            <Row
              title={word('approvals')}
              note={word('waiting', { count: plan.approvals.total })}
            >
              <PersonSelect
                label={word('approvals')}
                value={approvalsTo}
                people={approvers}
                none={word('byRule')}
                onChange={pick('approvals')}
              />
            </Row>
          ) : null}
        </div>
      ) : null}
      {named && !loading && nothing ? (
        <p className='text-13 text-muted-foreground'>{word('nothing')}</p>
      ) : null}
      {named ? null : (
        <p className='flex gap-2 rounded-lg bg-muted p-3 text-xs text-muted-foreground'>
          <Lock aria-hidden className='size-4 shrink-0' />
          <span>
            {sessions.data?.data.length
              ? word('signedOut', { count: sessions.data.data.length })
              : word('noLogin')}{' '}
            {word('kept')}
          </span>
        </p>
      )}
      {problem ? <SettingsError error={problem} inline /> : null}
    </section>
  );
}

export function HandoverDialog({
  people,
  onClose,
  onDone,
}: {
  /** One person, or several leaving together: the same dialog, one block each. */
  readonly people: readonly Person[];
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const word = (key: string, values?: Record<string, unknown>): string =>
    String(t(`shortForms.handover.${key}`, values));
  const [choices, setChoices] = useState<ReadonlyMap<string, Choice>>(
    new Map(),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const ids = people.map((person) => person.id).join(',');
  const leaving = useMemo(() => new Set(ids.split(',')), [ids]);
  const onChoice = useCallback(
    (id: string, choice: Choice) =>
      setChoices((old) => new Map(old).set(id, choice)),
    [],
  );
  const one = people.length === 1 ? people[0] : undefined;
  const ready = people.every((person) => choices.get(person.id)?.ready);
  const nothing = people.every((person) => choices.get(person.id)?.nothing);

  const run = async (): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      // One after another, each in its own transaction: a refusal stops here and says why.
      for (const person of people) {
        const query = { ...choices.get(person.id)?.query };
        const done = await submission.run(
          { action: 'lock', id: person.id, ...query },
          async (key) => {
            await api.request({
              path: buildListPath(
                `erp/users/${encodeURIComponent(person.id)}/lock`,
                query,
              ),
              method: 'POST',
              headers: { 'Idempotency-Key': key },
            });
            return true;
          },
        );
        if (!done) return;
        toaster.show({
          type: 'success',
          title: word('done', { name: person.name }),
        });
      }
      onDone();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormDialog
      open
      onClose={onClose}
      busy={busy || submission.submitting}
      header={
        <OverlayHeader
          lead={one ? <PersonLead id={one.id} name={one.name} /> : undefined}
          title={
            one
              ? word('title', { name: one.name })
              : word('titleMany', { count: people.length })
          }
        />
      }
      footer={
        <OverlayFooter
          cancelLabel={word('cancel')}
          cleanText=''
          primary={{
            label: ready && nothing ? word('leave') : word('confirm'),
            onClick: () => void run(),
            destructive: true,
            disabled: !ready,
            busy,
          }}
        />
      }
    >
      <div className='flex flex-col gap-4'>
        {people.map((person) => (
          <PersonLeave
            key={person.id}
            user={person}
            leaving={leaving}
            named={!one}
            onChoice={onChoice}
          />
        ))}
        {one ? null : (
          <p className='flex gap-2 rounded-lg bg-muted p-3 text-xs text-muted-foreground'>
            <Lock aria-hidden className='size-4 shrink-0' />
            <span>{word('keptMany')}</span>
          </p>
        )}
        {error ? <SettingsError error={error} inline /> : null}
      </div>
    </FormDialog>
  );
}
