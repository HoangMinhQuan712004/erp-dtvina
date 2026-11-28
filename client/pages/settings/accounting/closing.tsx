import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useRef, useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#components/ui/alert-dialog';

import { useSettingsData } from '../hooks.js';
import { AccountingSettingsPage } from './frame.js';
import { useRoles, useTitle } from '../permissions/data.js';
import { formatDate } from '../user-admin/model.js';
import { History, LockKeyhole } from 'lucide-react';
import {
  ReadOnlyValue,
  SettingRow,
  SettingsGroup,
  SettingsLayout,
} from '#components/settings-form';
import { DateField, RoleField } from './form.js';
import { FormFrame } from './form-frame.js';
import { asText, useAccountingForm } from './use-form.js';

interface AuditRow {
  readonly id: string;
  readonly occurredAt: string;
  readonly actorName: string | null;
  readonly changes: {
    readonly fields?: Record<string, { from?: unknown; to?: unknown }>;
  } | null;
}

const WATCHED = ['accountsFrozenTillDate', 'roleAllowedForFrozenEntries'];

/**
 * System settings → Kế toán → Khoá sổ (docs/design/accounting-ui.md, section 3): the date up to which postings are
 * closed and the role that may still write into it. Only the two fields are kept here; the check when a voucher is posted
 * is B8's (`PostingGuards.validateFrozenDate`). Moving the date earlier reopens a closed period, so it asks first.
 */
export default function AccountingClosingPage(): ReactElement {
  const { t, i18n } = useTranslation();
  const form = useAccountingForm('accounting/company', (draft) => {
    const json: Record<string, unknown> = {};
    for (const name of WATCHED)
      if (name in draft) json[name] = draft[name] === '' ? null : draft[name];
    return json;
  });
  const { current, canUpdate, value, set, error } = form;
  const label = (name: string) => t(`accounting.company.fields.${name}`);
  const [asking, setAsking] = useState(false);
  const answerRef = useRef<((go: boolean) => void) | undefined>(undefined);

  // Reopening: the new date is before the saved one (a cleared date reopens everything).
  const reopens = (): boolean => {
    const saved = asText(current?.accountsFrozenTillDate);
    if (!saved || !('accountsFrozenTillDate' in form.draft)) return false;
    const next = asText(value('accountsFrozenTillDate'));
    return next === '' || next < saved;
  };
  const confirm = (): Promise<boolean> => {
    if (!reopens()) return Promise.resolve(true);
    return new Promise((resolve) => {
      answerRef.current = (go) => {
        answerRef.current = undefined;
        setAsking(false);
        resolve(go);
      };
      setAsking(true);
    });
  };

  const canReadAudit = useCan({
    resource: { type: 'settings', id: 'audit.events' },
    action: 'read',
  }).can;
  const audit = useSettingsData<{ data: AuditRow[] }>(
    'audit/events?pageSize=30&actions=accounting.companyUpdate',
    { active: canReadAudit },
  );
  const recent = (audit.data?.data ?? [])
    .filter((row) => WATCHED.some((name) => row.changes?.fields?.[name]))
    .slice(0, 3);

  const dayFormat = new Intl.DateTimeFormat(i18n.language, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  /** A day as the date field writes it (day/month/year), or "chưa đặt". */
  const showDate = (raw: unknown): string => {
    const text = asText(raw);
    return text
      ? dayFormat.format(new Date(`${text}T12:00:00`))
      : t('accounting.closing.none');
  };
  const roles = useRoles().data?.data;
  const roleTitle = useTitle();
  /** A role by its title, once the roles are known. */
  const showRole = (raw: unknown): string => {
    const key = asText(raw);
    if (!key) return t('accounting.closing.none');
    const found = roles?.find((role) => role.key === key);
    return found ? roleTitle(found.title, found.key) : key;
  };

  return (
    <AccountingSettingsPage>
      <FormFrame form={form} confirm={confirm}>
        {current ? (
          <SettingsLayout>
            <SettingsGroup
              id='closing'
              tone='violet'
              icon={LockKeyhole}
              title={t('accounting.closing.section')}
              description={t('accounting.closing.description')}
            >
              <SettingRow
                id='accountsFrozenTillDate'
                controlId='company-frozenTill'
                label={label('accountsFrozenTillDate')}
                hint={t('accounting.closing.dateHint')}
                changed={form.changed('accountsFrozenTillDate')}
                previous={showDate(form.previous('accountsFrozenTillDate'))}
                error={error('accountsFrozenTillDate')}
                control={
                  canUpdate ? (
                    <DateField
                      id='company-frozenTill'
                      label={label('accountsFrozenTillDate')}
                      value={asText(value('accountsFrozenTillDate'))}
                      onChange={(next) => set('accountsFrozenTillDate', next)}
                    />
                  ) : (
                    <ReadOnlyValue empty={t('accounting.closing.none')}>
                      {asText(current.accountsFrozenTillDate)
                        ? showDate(current.accountsFrozenTillDate)
                        : undefined}
                    </ReadOnlyValue>
                  )
                }
              />
              {/* A reader sees the date only (docs/design/accounting-ui.md, "Trạng thái"). */}
              {canUpdate ? (
                <SettingRow
                  id='roleAllowedForFrozenEntries'
                  controlId='company-frozenRole'
                  label={label('roleAllowedForFrozenEntries')}
                  hint={t('accounting.closing.roleHint')}
                  changed={form.changed('roleAllowedForFrozenEntries')}
                  previous={showRole(
                    form.previous('roleAllowedForFrozenEntries'),
                  )}
                  error={error('roleAllowedForFrozenEntries')}
                  control={
                    <RoleField
                      id='company-frozenRole'
                      label={label('roleAllowedForFrozenEntries')}
                      value={asText(value('roleAllowedForFrozenEntries'))}
                      onChange={(next) =>
                        set('roleAllowedForFrozenEntries', next)
                      }
                    />
                  }
                />
              ) : null}
            </SettingsGroup>
            {canReadAudit ? (
              <SettingsGroup
                id='closing-recent'
                tone='slate'
                icon={History}
                title={t('accounting.closing.recent')}
                footer={
                  <Link
                    to='/settings/audit/events?module=accounting'
                    className='text-sm text-primary underline-offset-4 hover:underline'
                  >
                    {t('accounting.closing.openLog')}
                  </Link>
                }
              >
                {recent.length === 0 ? (
                  <p className='px-4 pb-4 text-sm text-muted-foreground'>
                    {audit.data
                      ? t('accounting.closing.noChanges')
                      : t('accounting.closing.loading')}
                  </p>
                ) : (
                  <ul className='flex flex-col'>
                    {recent.map((row) => {
                      const date = row.changes?.fields?.accountsFrozenTillDate;
                      const role =
                        row.changes?.fields?.roleAllowedForFrozenEntries;
                      return (
                        <li
                          key={row.id}
                          className='flex flex-col gap-0.5 border-t px-4 py-3 text-sm @[640px]/settings:px-5'
                        >
                          {date ? (
                            <span>
                              {t('accounting.closing.dateChanged', {
                                from: showDate(date.from),
                                to: showDate(date.to),
                              })}
                            </span>
                          ) : null}
                          {role ? (
                            <span>
                              {t('accounting.closing.roleChanged', {
                                from: showRole(role.from),
                                to: showRole(role.to),
                              })}
                            </span>
                          ) : null}
                          <span className='text-muted-foreground'>
                            {row.actorName ?? t('accounting.closing.system')}
                            {', '}
                            {formatDate(row.occurredAt, i18n.language, true)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </SettingsGroup>
            ) : null}
          </SettingsLayout>
        ) : null}
      </FormFrame>
      <AlertDialog
        open={asking}
        onOpenChange={(open) => {
          if (!open) answerRef.current?.(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('accounting.closing.reopenTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('accounting.closing.reopenBody', {
                from: showDate(current?.accountsFrozenTillDate),
                to: showDate(value('accountsFrozenTillDate')),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('accounting.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              variant='destructive'
              onClick={() => answerRef.current?.(true)}
            >
              {t('accounting.closing.reopenConfirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AccountingSettingsPage>
  );
}
