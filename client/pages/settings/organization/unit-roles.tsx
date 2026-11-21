import { useApiClient, useToaster } from '@nocobase/app-client';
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
import { ShieldCheckIcon } from 'lucide-react';
import { Link } from 'react-router';

import { useRolePermission } from '../hooks.js';
import { roleTone } from '../permissions/data.js';
import { ConfirmAction, SettingsError } from '../shared.js';
import type { OrgUnitRow } from './model.js';

type RoleTitle = string | { readonly key: string; readonly ns?: string };

interface UnitRole {
  readonly key: string;
  readonly title?: RoleTitle;
  readonly tone: string | null;
}

/** `GET /api/erp/permissions/units/:unitId/roles`. */
interface UnitRolesData {
  /** `everyone`: every signed-in person holds it, not the unit; it cannot be taken from the unit. */
  readonly held: readonly (UnitRole & { readonly everyone: boolean })[];
  readonly assignable: readonly UnitRole[];
}

const pathOf = (unitId: string, key?: string) =>
  `erp/permissions/units/${encodeURIComponent(unitId)}/roles${
    key ? `/${encodeURIComponent(key)}` : ''
  }`;

/**
 * The Roles tab: roles assigned to the unit, which its members and the members of every unit below receive. Shown to
 * whoever has the Users permission "Gán vai trò" (organization.md), the only permission its routes check besides the
 * Organisation read the page already needs; not the Roles permission. Roles for a job stay on each person
 * (organization.md, "Phân quyền theo tổ chức").
 */
export function UnitRoles({
  unit,
}: {
  readonly unit: OrgUnitRow;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  // "Ai đang có" opens the role on the Permissions page, which needs the Roles read.
  const canReadRoles = useRolePermission('read');
  const [state, setState] = useState<{
    unit: string;
    data?: UnitRolesData;
    error?: unknown;
  }>({ unit: unit.id });
  const [revision, setRevision] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [revoking, setRevoking] = useState<UnitRole>();

  const titleOf = useCallback(
    (role: UnitRole) =>
      role.title === undefined
        ? role.key
        : typeof role.title === 'string'
          ? role.title
          : t(role.title.key, { ns: role.title.ns, defaultValue: role.key }),
    [t],
  );

  useEffect(() => {
    let current = true;
    void (async () => {
      try {
        const reply = await api.request<{ data: UnitRolesData }>({
          path: pathOf(unit.id),
        });
        if (current) setState({ unit: unit.id, data: reply.data });
      } catch (next) {
        if (current) setState({ unit: unit.id, error: next });
      }
    })();
    return () => {
      current = false;
    };
  }, [api, revision, unit.id]);

  const loaded = state.unit === unit.id ? state : { unit: unit.id };
  const options = (loaded.data?.assignable ?? [])
    .map((role) => ({ value: role.key, label: titleOf(role) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'vi'));

  const change = async (key: string, held: boolean) => {
    setBusy(true);
    setError(undefined);
    try {
      const reply = await api.request<{ data: UnitRolesData }>({
        path: pathOf(unit.id, key),
        method: held ? 'PUT' : 'DELETE',
      });
      setState({ unit: unit.id, data: reply.data });
      toaster.show({
        type: 'success',
        title: t(held ? 'org.roles.assigned' : 'org.roles.revoked'),
      });
      if (held) setPicked(null);
      else setRevoking(undefined);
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
      {loaded.data ? (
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
            onClick={() => {
              if (picked) void change(picked, true);
            }}
          >
            {t('org.roles.assign')}
          </PendingButton>
        </div>
      ) : null}
      {!loaded.data && !loaded.error ? (
        <Loading />
      ) : loaded.data ? (
        loaded.data.held.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('org.roles.role')}</TableHead>
                <TableHead>{t('org.roles.source')}</TableHead>
                <TableHead className='w-24' />
              </TableRow>
            </TableHeader>
            <TableBody>
              {loaded.data.held.map((role) => (
                <TableRow key={role.key}>
                  <TableCell>
                    <span className='flex min-w-0 flex-col items-start gap-1'>
                      <ToneChip tone={roleTone(role)} icon={ShieldCheckIcon}>
                        {titleOf(role)}
                      </ToneChip>
                      {canReadRoles ? (
                        <Link
                          to={`/settings/permissions?tab=roles&role=${encodeURIComponent(role.key)}&sub=assignees`}
                          className='text-xs text-primary underline-offset-4 hover:underline'
                        >
                          {t('org.roles.whoHolds')}
                        </Link>
                      ) : null}
                    </span>
                  </TableCell>
                  <TableCell>
                    {role.everyone ? (
                      <StatusBadge tone='neutral'>
                        {t('org.roles.default')}
                      </StatusBadge>
                    ) : (
                      t('org.roles.direct')
                    )}
                  </TableCell>
                  <TableCell className='text-right'>
                    {role.everyone ? null : (
                      <Button
                        variant='ghost'
                        size='sm'
                        disabled={busy}
                        onClick={() => setRevoking(role)}
                      >
                        {t('org.roles.revoke')}
                      </Button>
                    )}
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
        title={t('org.roles.revokeTitle', {
          role: revoking ? titleOf(revoking) : '',
        })}
        description={t('org.roles.revokeDescription', { name: unit.title })}
        confirmLabel={t('org.roles.revoke')}
        busy={busy}
        onCancel={() => setRevoking(undefined)}
        onConfirm={() => {
          if (revoking) void change(revoking.key, false);
        }}
      />
    </div>
  );
}
