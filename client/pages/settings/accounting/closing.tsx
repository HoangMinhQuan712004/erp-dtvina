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
import { SettingsModulePage } from '../settings-module-page.js';
import { useRoles, useTitle } from '../permissions/data.js';
import { formatDate } from '../user-admin/model.js';
import { DateField, Field, RoleField, Section } from './form.js';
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
    <SettingsModulePage
      title={t('accounting.closing.title')}
      description={t('accounting.closing.description')}
    >
      <FormFrame form={form} confirm={confirm}>
        {current ? (
          <>
            <Section title={t('accounting.closing.section')}>
              <Field
                id='company-frozenTill'
                label={label('accountsFrozenTillDate')}
                hint={t('accounting.closing.dateHint')}
                error={error('accountsFrozenTillDate')}
              >
                <DateField
                  id='company-frozenTill'
                  label={label('accountsFrozenTillDate')}
                  value={asText(value('accountsFrozenTillDate'))}
                  disabled={!canUpdate}
                  onChange={(next) => set('accountsFrozenTillDate', next)}
                />
              </Field>
              {/* A reader sees the date only (docs/design/accounting-ui.md, "Trạng thái"). */}
              {canUpdate ? (
                <Field
                  id='company-frozenRole'
                  label={label('roleAllowedForFrozenEntries')}
                  hint={t('accounting.closing.roleHint')}
                  error={error('roleAllowedForFrozenEntries')}
                >
                  <RoleField
                    id='company-frozenRole'
                    label={label('roleAllowedForFrozenEntries')}
                    value={asText(value('roleAllowedForFrozenEntries'))}
                    disabled={!canUpdate}
                    onChange={(next) =>
                      set('roleAllowedForFrozenEntries', next)
                    }
                  />
                </Field>
              ) : null}
            </Section>
            {canReadAudit ? (
              <section className='flex flex-col gap-3'>
                <div className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1'>
                  <h2 className='text-base font-semibold'>
                    {t('accounting.closing.recent')}
                  </h2>
                  <Link
                    to='/settings/audit/events?module=accounting'
                    className='text-sm text-primary underline-offset-4 hover:underline'
                  >
                    {t('accounting.closing.openLog')}
                  </Link>
                </div>
                {recent.length === 0 ? (
                  <p className='text-sm text-muted-foreground'>
                    {audit.data
                      ? t('accounting.closing.noChanges')
                      : t('accounting.closing.loading')}
                  </p>
                ) : (
                  <ul className='flex flex-col divide-y rounded-lg border'>
                    {recent.map((row) => {
                      const date = row.changes?.fields?.accountsFrozenTillDate;
                      const role =
                        row.changes?.fields?.roleAllowedForFrozenEntries;
                      return (
                        <li
                          key={row.id}
                          className='flex flex-col gap-0.5 p-3 text-sm'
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
                            {' - '}
                            {formatDate(row.occurredAt, i18n.language, true)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            ) : null}
          </>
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
    </SettingsModulePage>
  );
}
