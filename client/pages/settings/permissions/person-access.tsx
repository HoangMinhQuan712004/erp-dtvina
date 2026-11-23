import { ApiClientError, useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState, type ReactElement } from 'react';

import { PendingButton } from '#components/pending-button';
import { StatusBadge } from '#components/status-badge';
import { Alert, AlertDescription } from '#components/ui/alert';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';

import { useSettingsData } from '../hooks.js';
import { SettingsError, SettingsLoading } from '../shared.js';
import { PersonRoles } from '../user-admin/person-roles.js';
import type { ErpUser } from '../user-admin/model.js';
import {
  queryOf,
  useAdminItems,
  useAdminLabel,
  useCatalog,
  useTitle,
} from './data.js';
import { useActionLabel } from './data.js';
import {
  SCOPE_LABEL,
  type AssignmentVia,
  type DataScope,
  type Title,
  type UnitRef,
} from './model.js';

interface Effective {
  readonly userId: string;
  readonly name: string;
  readonly position: 'head' | 'deputy' | 'staff' | null;
  readonly primaryUnit: { id: string; title: string } | null;
  readonly unrestricted: boolean;
  readonly roles: readonly {
    key: string;
    title: Title;
    description: string | null;
    unrestricted: boolean;
    via: readonly AssignmentVia[];
    /** The units "Cùng đơn vị" is narrowed to in effect; null when not limited. */
    unitLimit?: readonly UnitRef[] | null;
  }[];
  readonly documents: readonly {
    type: string;
    actions: readonly {
      name: string;
      scope: DataScope | null;
      roles: string[];
    }[];
    groups: readonly { key: string; level: 'view' | 'edit'; roles: string[] }[];
  }[];
  readonly admin: readonly {
    resource: { type: string; id: string };
    actions: { name: string; roles: string[] }[];
  }[];
}

type CheckReason =
  | { kind: 'unrestricted' }
  | { kind: 'scope'; scope: 'erp.all'; roles: string[] }
  | {
      kind: 'scope';
      scope: 'erp.unit';
      roles: string[];
      unitTitle: string;
      /** The roles held at units, and those units ("Cùng đơn vị, tại Phòng A"). */
      at?: readonly { role: string; units: readonly UnitRef[] }[];
    }
  | {
      kind: 'scope';
      scope: 'erp.personal';
      roles: string[];
      through: {
        id: string;
        number: string | null;
        relation: 'created' | 'owns';
      } | null;
    }
  | { kind: 'approver' }
  | { kind: 'viewer' }
  | { kind: 'coordinator'; unitTitle: string };

interface DocumentCheck {
  readonly type: string;
  readonly id: string;
  readonly number: string | null;
  readonly status: string | null;
  readonly view: { allowed: boolean; reasons: CheckReason[]; denial?: string };
  readonly update: {
    allowed: boolean;
    reasons: CheckReason[];
    denial?: string;
  };
}

/**
 * The profile's Quyền tab (access-redesign.md, "Hồ sơ"): Vai trò đang có (direct roles changed in place, every other
 * way of holding shown with a link), then Quyền thực tế per document type and administration item (named, never by
 * resource id), then Kiểm tra một chứng từ. Without Roles view only the direct roles show.
 */
export function AccessPanel({
  user,
  canRead,
  onSaved,
}: {
  readonly user: ErpUser;
  /** Roles view: the effective permissions and the check need it. */
  readonly canRead: boolean;
  readonly onSaved: () => void;
}): ReactElement {
  const effective = useSettingsData<{ data: Effective }>(
    `erp/permissions/users/${encodeURIComponent(user.id)}/effective`,
    { active: canRead },
  );
  const person = effective.data?.data;
  const changed = () => {
    onSaved();
    if (canRead) effective.reload();
  };
  if (!canRead) return <PersonRoles user={user} onSaved={changed} />;
  if (effective.error)
    return <SettingsError error={effective.error} retry={effective.reload} />;
  if (!person) return <SettingsLoading />;
  return (
    <div className='flex flex-col gap-6'>
      <PersonRoles user={user} held={person.roles} onSaved={changed} />
      <PersonAccess person={person} />
    </div>
  );
}

function Section({
  title,
  children,
}: {
  readonly title: string;
  readonly children: React.ReactNode;
}): ReactElement {
  return (
    <section className='flex flex-col gap-2'>
      <h3 className='text-sm font-semibold'>{title}</h3>
      {children}
    </section>
  );
}

function PersonAccess({
  person,
}: {
  readonly person: Effective;
}): ReactElement {
  const { t } = useTranslation();
  const title = useTitle();
  const action = useActionLabel();
  const catalog = useCatalog();
  const admin = useAdminItems();
  const adminLabel = useAdminLabel(admin.items);
  const roleTitle = useMemo(
    () =>
      new Map(
        person.roles.map((role) => [role.key, title(role.title, role.key)]),
      ),
    [person.roles, title],
  );
  const types = new Map(
    (catalog.data?.data.types ?? []).map((type) => [type.key, type]),
  );
  const typeTitle = (key: string) => {
    const value = types.get(key)?.title;
    return value ? t(value, { defaultValue: value }) : key;
  };
  const rolesOf = (keys: readonly string[]) =>
    keys.map((key) => roleTitle.get(key) ?? key).join(', ');

  return (
    <div className='flex flex-col gap-6'>
      {person.unrestricted ? (
        <Alert>
          <AlertDescription>
            {t('permissionAdmin.users.sheet.unrestricted')}
          </AlertDescription>
        </Alert>
      ) : null}
      <Section title={t('permissionAdmin.users.sheet.effective')}>
        {person.documents.length ? (
          <ul className='flex flex-col divide-y rounded-lg border'>
            {person.documents.map((doc) => (
              <li key={doc.type} className='flex flex-col gap-1 p-3 text-sm'>
                <span className='font-medium'>{typeTitle(doc.type)}</span>
                <ul className='flex flex-col gap-0.5'>
                  {doc.actions.map((item) => (
                    <li key={item.name}>
                      {action(types.get(doc.type), item.name)}
                      {item.scope ? `: ${t(SCOPE_LABEL[item.scope])}` : ''}
                      <span className='text-muted-foreground'>
                        {' '}
                        ({t('permissionAdmin.users.sheet.fromRoles')}{' '}
                        {rolesOf(item.roles)})
                      </span>
                    </li>
                  ))}
                  {doc.groups.map((group) => {
                    const groupTitle = types
                      .get(doc.type)
                      ?.groups.find((item) => item.key === group.key)?.title;
                    return (
                      <li key={`group:${group.key}`}>
                        {groupTitle
                          ? t(groupTitle, { defaultValue: groupTitle })
                          : group.key}
                        : {t(`docs.groupLevels.${group.level}`)}
                        <span className='text-muted-foreground'>
                          {' '}
                          ({t('permissionAdmin.users.sheet.fromRoles')}{' '}
                          {rolesOf(group.roles)})
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p className='text-sm text-muted-foreground'>
            {t('permissionAdmin.users.sheet.noEffective')}
          </p>
        )}
      </Section>

      {person.admin.length ? (
        <Section title={t('permissionAdmin.users.sheet.admin')}>
          <ul className='flex flex-col gap-1 text-sm'>
            {person.admin.map((item) => (
              <li
                key={`${item.resource.type}:${item.resource.id}`}
                className='flex flex-col gap-0.5'
              >
                <span className='font-medium'>
                  {adminLabel(item.resource) ??
                    t('permissionAdmin.users.sheet.otherAdmin')}
                </span>
                <span className='text-muted-foreground'>
                  {item.actions
                    .map(
                      (entry) =>
                        adminLabel(item.resource, entry.name) ?? entry.name,
                    )
                    .join(', ')}{' '}
                  ({t('permissionAdmin.users.sheet.fromRoles')}{' '}
                  {rolesOf([
                    ...new Set(item.actions.flatMap((entry) => entry.roles)),
                  ])}
                  )
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <DocumentCheckForm
        userId={person.userId}
        rolesOf={rolesOf}
        typeTitle={typeTitle}
      />
    </div>
  );
}

function DocumentCheckForm({
  userId,
  rolesOf,
  typeTitle,
}: {
  readonly userId: string;
  readonly rolesOf: (keys: readonly string[]) => string;
  readonly typeTitle: (key: string) => string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const [number, setNumber] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<DocumentCheck>();
  const [error, setError] = useState<unknown>();
  const notFound =
    error instanceof ApiClientError && error.reason === 'DOC_NOT_FOUND';

  const run = async () => {
    if (!number.trim()) return;
    setBusy(true);
    setError(undefined);
    setResult(undefined);
    try {
      const response = await api.request<{ data: DocumentCheck }>({
        path: `erp/permissions/users/${encodeURIComponent(userId)}/check${queryOf({ number: number.trim() })}`,
      });
      setResult(response.data);
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };

  const reason = (item: CheckReason): string => {
    const roles = 'roles' in item ? rolesOf(item.roles) : '';
    if (item.kind === 'unrestricted')
      return t('permissionAdmin.check.reasons.unrestricted');
    if (item.kind === 'approver')
      return t('permissionAdmin.check.reasons.approver');
    if (item.kind === 'viewer')
      return t('permissionAdmin.check.reasons.viewer');
    if (item.kind === 'coordinator')
      return t('permissionAdmin.check.reasons.coordinator', {
        unit: item.unitTitle,
      });
    if (item.scope === 'erp.all')
      return t('permissionAdmin.check.reasons.all', { roles });
    if (item.scope === 'erp.unit') {
      const base = t('permissionAdmin.check.reasons.unit', {
        roles,
        unit: item.unitTitle,
      });
      const at = (item.at ?? []).map((entry) =>
        t('permissionAdmin.check.reasons.unitAt', {
          role: rolesOf([entry.role]),
          units: entry.units.map((unit) => unit.title).join(', '),
        }),
      );
      return at.length ? `${base} (${at.join('; ')})` : base;
    }
    if (!item.through)
      return t('permissionAdmin.check.reasons.personalChainUnknown', { roles });
    const relation = t(
      `permissionAdmin.check.reasons.${item.through.relation}`,
    );
    return result && item.through.id === result.id
      ? t('permissionAdmin.check.reasons.personalSelf', { roles, relation })
      : t('permissionAdmin.check.reasons.personalChain', {
          roles,
          relation,
          doc: item.through.number ?? item.through.id,
        });
  };
  const because = (part: DocumentCheck['view']) =>
    part.allowed
      ? part.reasons
          .map((item) =>
            t('permissionAdmin.check.because', { reason: reason(item) }),
          )
          .join(' ')
      : part.denial
        ? t('permissionAdmin.check.because', {
            reason: t(`permissionAdmin.check.denials.${part.denial}`, {
              status: result?.status
                ? t(`docs.statuses.${result.status}`, {
                    defaultValue: result.status,
                  })
                : '',
            }),
          })
        : '';

  return (
    <Section title={t('permissionAdmin.users.sheet.check')}>
      <p className='text-sm text-muted-foreground'>
        {t('permissionAdmin.users.sheet.checkHint')}
      </p>
      {/* A lookup, not a form: typing a number here is no unsaved change for the drawer to ask about. */}
      <div
        role='search'
        className='flex flex-col gap-2 sm:flex-row sm:items-end'
      >
        <div className='flex flex-1 flex-col gap-1'>
          <Label htmlFor={`check-${userId}`}>
            {t('permissionAdmin.users.sheet.number')}
          </Label>
          <Input
            id={`check-${userId}`}
            value={number}
            aria-invalid={notFound || undefined}
            aria-describedby={notFound ? `check-${userId}-error` : undefined}
            onChange={(event) => setNumber(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void run();
              }
            }}
          />
          {notFound ? (
            <p
              id={`check-${userId}-error`}
              className='text-xs text-destructive'
            >
              {t('permissionAdmin.errors.DOC_NOT_FOUND')}
            </p>
          ) : null}
        </div>
        <PendingButton
          variant='outline'
          busy={busy}
          disabled={!number.trim()}
          onClick={() => void run()}
        >
          {t('permissionAdmin.users.sheet.checkRun')}
        </PendingButton>
      </div>
      {error && !notFound ? <SettingsError error={error} /> : null}
      {result ? (
        <div
          className='flex flex-col gap-1 rounded-lg border p-3 text-sm'
          aria-live='polite'
        >
          <p>
            <span className='font-medium'>
              {t(
                result.view.allowed
                  ? 'permissionAdmin.check.viewYes'
                  : 'permissionAdmin.check.viewNo',
                {
                  doc: result.number ?? result.id,
                },
              )}
            </span>{' '}
            {because(result.view)}
          </p>
          <p>
            <span className='font-medium'>
              {t(
                result.update.allowed
                  ? 'permissionAdmin.check.updateYes'
                  : 'permissionAdmin.check.updateNo',
              )}
            </span>{' '}
            {because(result.update)}
          </p>
          <span className='text-xs text-muted-foreground'>
            {typeTitle(result.type)}
          </span>
        </div>
      ) : null}
    </Section>
  );
}

export function SignIns({ userId }: { readonly userId: string }): ReactElement {
  const { t, i18n } = useTranslation();
  const request = useSettingsData<{
    data: {
      id: string;
      occurredAt: string;
      result: string;
      ip: string | null;
      browser: string | null;
      os: string | null;
    }[];
  }>(
    `audit/events${queryOf({ action: 'auth.signIn', objectId: userId, pageSize: 5 })}`,
  );
  const format = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'short',
    timeStyle: 'short',
  });
  return (
    <Section title={t('permissionAdmin.users.sheet.signIns')}>
      {request.error ? (
        <SettingsError error={request.error} inline />
      ) : !request.data ? (
        <SettingsLoading />
      ) : request.data.data.length ? (
        <ul className='flex flex-col gap-1 text-sm'>
          {request.data.data.map((row) => (
            <li key={row.id} className='flex flex-wrap items-center gap-2'>
              <span className='tabular-nums'>
                {format.format(new Date(row.occurredAt))}
              </span>
              <StatusBadge
                tone={row.result === 'denied' ? 'danger' : 'success'}
                size='sm'
              >
                {t(`audit.results.${row.result}`, { defaultValue: row.result })}
              </StatusBadge>
              <span className='text-muted-foreground'>
                {[row.browser, row.os, row.ip].filter(Boolean).join(', ')}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className='text-sm text-muted-foreground'>
          {t('permissionAdmin.users.sheet.noSignIns')}
        </p>
      )}
    </Section>
  );
}
