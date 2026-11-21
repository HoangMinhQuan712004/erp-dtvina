import { useToaster } from '@nocobase/app-client';
import {
  useAuthorizationClient,
  type PermissionSet,
} from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useCallback, useEffect, useState, type ReactElement } from 'react';

import { EmptyState } from '#components/empty-state';
import { Loading } from '#components/loading';
import { PendingButton } from '#components/pending-button';
import { StatusBadge } from '#components/status-badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#components/ui/table';
import { Button } from '#components/ui/button';
import { ToneChip } from '#components/tone-chip';
import { toneOf } from '#components/tone';
import { ShieldCheckIcon } from 'lucide-react';
import { Link } from 'react-router';

import { ConfirmAction, SettingsError } from '../shared.js';
import type { OrgUnitRow } from './model.js';

interface HeldRole {
  readonly key: string;
  readonly title: string;
  /** The assignment to this unit; absent for a set every subject holds by default. */
  readonly assignmentId?: string;
}

/**
 * The Roles tab: roles assigned to the unit, which its members and the members of every unit below receive. It reads
 * and writes through the authorization plugin's own assignment routes, so it needs the Roles permission (view to see,
 * assign to change). Roles for a job stay on each person (organization.md, "Phân quyền theo tổ chức").
 */
export function UnitRoles({
  unit,
  canAssign,
}: {
  readonly unit: OrgUnitRow;
  readonly canAssign: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const client = useAuthorizationClient();
  const toaster = useToaster();
  const [state, setState] = useState<{
    unit: string;
    held?: readonly HeldRole[];
    all?: readonly PermissionSet[];
    error?: unknown;
  }>({ unit: unit.id });
  const [revision, setRevision] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [revoking, setRevoking] = useState<HeldRole>();

  const titleOf = useCallback(
    (set: Pick<PermissionSet, 'key' | 'title'>) =>
      set.title === undefined
        ? set.key
        : typeof set.title === 'string'
          ? set.title
          : t(set.title.key, { ns: set.title.ns, defaultValue: set.key }),
    [t],
  );

  useEffect(() => {
    let current = true;
    const subject = { type: 'org.unit', id: unit.id };
    void (async () => {
      try {
        const [effective, all] = await Promise.all([
          client.getEffective(subject),
          canAssign ? client.listPermissionSets() : Promise.resolve([]),
        ]);
        // One assignment list per held role: a handful of requests, never one per unit or person.
        const held = await Promise.all(
          effective.map(async (set) => {
            const assignments = await client.listAssignments(set.key);
            const own = assignments.find(
              (row) =>
                row.subject.type === subject.type &&
                row.subject.id === subject.id,
            );
            return {
              key: set.key,
              title: titleOf(set),
              ...(own ? { assignmentId: own.id } : {}),
            };
          }),
        );
        if (current) setState({ unit: unit.id, held, all });
      } catch (next) {
        if (current) setState({ unit: unit.id, error: next });
      }
    })();
    return () => {
      current = false;
    };
  }, [canAssign, client, revision, titleOf, unit.id]);

  const loaded = state.unit === unit.id ? state : { unit: unit.id };
  const heldKeys = new Set(loaded.held?.map((role) => role.key));
  const options = (loaded.all ?? [])
    .filter((set) => !heldKeys.has(set.key) && !set.unrestricted)
    .map((set) => ({ value: set.key, label: titleOf(set) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'vi'));

  const assign = async () => {
    if (!picked) return;
    setBusy(true);
    setError(undefined);
    try {
      await client.assign(picked, {
        subject: { type: 'org.unit', id: unit.id },
      });
      toaster.show({ type: 'success', title: t('org.roles.assigned') });
      setPicked(null);
      setRevision((value) => value + 1);
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };
  const revoke = async (role: HeldRole) => {
    if (!role.assignmentId) return;
    setBusy(true);
    setError(undefined);
    try {
      await client.revoke(role.key, role.assignmentId);
      toaster.show({ type: 'success', title: t('org.roles.revoked') });
      setRevoking(undefined);
      setRevision((value) => value + 1);
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className='flex max-w-3xl flex-col gap-4'>
      <p className='text-sm text-muted-foreground'>
        {t('org.roles.description', { name: unit.title })}
      </p>
      <p className='text-sm text-muted-foreground'>
        {t('org.roles.adminNote')}
      </p>
      <SettingsError
        error={error ?? loaded.error}
        retry={() => setRevision((value) => value + 1)}
      />
      {canAssign && loaded.held ? (
        <div className='flex flex-col gap-2 sm:flex-row'>
          <Select
            items={options}
            value={picked}
            disabled={busy || !options.length}
            onValueChange={(next) => setPicked(next ?? null)}
          >
            <SelectTrigger
              aria-label={t('org.roles.pick')}
              className='w-full sm:w-80'
            >
              <SelectValue placeholder={t('org.roles.pick')} />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <PendingButton
            variant='outline'
            busy={busy}
            disabled={!picked}
            onClick={() => void assign()}
          >
            {t('org.roles.assign')}
          </PendingButton>
        </div>
      ) : null}
      {!loaded.held && !loaded.error ? (
        <Loading />
      ) : loaded.held ? (
        loaded.held.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('org.roles.role')}</TableHead>
                <TableHead>{t('org.roles.source')}</TableHead>
                <TableHead className='w-24' />
              </TableRow>
            </TableHeader>
            <TableBody>
              {loaded.held.map((role) => (
                <TableRow key={role.key}>
                  <TableCell>
                    <span className='flex min-w-0 flex-col items-start gap-1'>
                      <ToneChip tone={toneOf(role.key)} icon={ShieldCheckIcon}>
                        {role.title}
                      </ToneChip>
                      <Link
                        to={`/settings/permissions?tab=roles&role=${encodeURIComponent(role.key)}&sub=assignees`}
                        className='text-xs text-primary underline-offset-4 hover:underline'
                      >
                        {t('org.roles.whoHolds')}
                      </Link>
                    </span>
                  </TableCell>
                  <TableCell>
                    {role.assignmentId ? (
                      t('org.roles.direct')
                    ) : (
                      <StatusBadge tone='neutral'>
                        {t('org.roles.default')}
                      </StatusBadge>
                    )}
                  </TableCell>
                  <TableCell className='text-right'>
                    {canAssign && role.assignmentId ? (
                      <Button
                        variant='ghost'
                        size='sm'
                        disabled={busy}
                        onClick={() => setRevoking(role)}
                      >
                        {t('org.roles.revoke')}
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <EmptyState
            icon={ShieldCheckIcon}
            tone='violet'
            title={t('org.roles.noneTitle')}
            description={t('org.roles.none')}
          />
        )
      ) : null}
      <ConfirmAction
        open={revoking !== undefined}
        title={t('org.roles.revokeTitle', { role: revoking?.title ?? '' })}
        description={t('org.roles.revokeDescription', { name: unit.title })}
        confirmLabel={t('org.roles.revoke')}
        busy={busy}
        onCancel={() => setRevoking(undefined)}
        onConfirm={() => {
          if (revoking) void revoke(revoking);
        }}
      />
    </div>
  );
}
