/**
 * "Cho X nghỉ" (mock `mo-cho-nghi`, `fullEntry` off): one dialog that names who takes over each thing the person leaves
 * behind, then locks the account. The unit heads are changed first (`org/units/:id`), then
 * `POST erp/users/:userId/lock` moves the waiting approvals and the assigned work to the people named.
 */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Lock } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';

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

export function HandoverDialog({
  user,
  onClose,
  onDone,
}: {
  readonly user: Person;
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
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
            page.data.filter((row) => row.id !== user.id && !row.disabled),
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
  }, [api, known, user.id, wanted]);

  const [picked, setPicked] = useState<Readonly<Record<string, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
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
  const workTo =
    picked.work ??
    (firstSuccessor !== NONE ? firstSuccessor : (everyone[0]?.id ?? NONE));
  const planned = plan?.approvals.destinations.find((row) => row.user)?.user;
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

  const run = async (): Promise<void> => {
    setBusy(true);
    setError(undefined);
    try {
      const query: Record<string, string> = {};
      if (plan?.approvals.total && approvalsTo !== NONE)
        query.approvalsTo = approvalsTo;
      if (plan?.work.assigned && workTo !== NONE) query.workTo = workTo;
      if (canOrg)
        for (const unit of headed) {
          const next = successorOf(unit);
          if (next === NONE) continue;
          await api.request({
            path: `org/units/${encodeURIComponent(unit.id)}`,
            method: 'PATCH',
            json: {
              headId: next,
              deputyIds: unit.deputies
                .map((person) => person.id)
                .filter((id) => id !== next && id !== user.id),
            },
          });
        }
      const done = await submission.run(
        { action: 'lock', id: user.id, ...query },
        async (key) => {
          await api.request({
            path: buildListPath(
              `erp/users/${encodeURIComponent(user.id)}/lock`,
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
        title: word('done', { name: user.name }),
      });
      onDone();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  const nothing =
    plan &&
    !plan.approvals.total &&
    !plan.work.assigned &&
    !(canOrg && headed.length);
  const problem = error ?? failed ?? preview.error;

  return (
    <FormDialog
      open
      onClose={onClose}
      busy={busy || submission.submitting}
      header={
        <OverlayHeader
          lead={<PersonLead id={user.id} name={user.name} />}
          title={word('title', { name: user.name })}
        />
      }
      footer={
        <OverlayFooter
          cancelLabel={word('cancel')}
          cleanText=''
          primary={{
            label: nothing ? word('leave') : word('confirm'),
            onClick: () => void run(),
            destructive: true,
            disabled: loading,
            busy,
          }}
        />
      }
    >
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
                  title={word('head', { unit: unit.title })}
                  note={word('headNote')}
                >
                  <PersonSelect
                    label={word('head', { unit: unit.title })}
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
              note={plan.work.units
                .map((unit) => unit.title)
                .filter(Boolean)
                .join(', ')}
            >
              <PersonSelect
                label={word('work', { count: plan.work.assigned })}
                value={workTo}
                people={everyone}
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
      <p className='flex gap-2 rounded-lg bg-muted p-3 text-xs text-muted-foreground'>
        <Lock aria-hidden className='size-4 shrink-0' />
        <span>
          {sessions.data?.data.length
            ? word('signedOut', { count: sessions.data.data.length })
            : word('noLogin')}{' '}
          {word('kept')}
        </span>
      </p>
      {problem ? <SettingsError error={problem} inline /> : null}
    </FormDialog>
  );
}
