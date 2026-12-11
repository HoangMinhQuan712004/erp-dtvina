import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { Loading } from '#components/loading';
import { PendingButton } from '#components/pending-button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';

import { SettingsModulePage } from '../settings/settings-module-page.js';
import { SettingsError } from '../settings/shared.js';
import { useRefresh, useRefusalText, useSettings, write } from './admin.js';

/**
 * System settings > Mau in > Cai dat: the lines under the company's name on a printed header. The name and the tax code
 * come from the company (Cai dat ke toan) and are shown here only to say so.
 */
export default function PrintSettingsPage(): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const refresh = useRefresh();
  const refusal = useRefusalText();
  const settings = useSettings();
  const [draft, setDraft] = useState<Partial<Record<'address' | 'phone' | 'email', string>>>({});
  const [saving, setSaving] = useState(false);
  const current = settings.data;
  const value = (name: 'address' | 'phone' | 'email'): string =>
    draft[name] ?? current?.[name] ?? '';
  const dirty = Object.keys(draft).length > 0;
  const save = async () => {
    setSaving(true);
    try {
      await write(api, { path: 'print/settings', method: 'PUT', json: draft });
      setDraft({});
      await refresh();
      toaster.show({ type: 'success', title: t('print.admin.settings.saved') });
    } catch (error) {
      toaster.show({ type: 'error', title: refusal(error) });
    } finally {
      setSaving(false);
    }
  };
  return (
    <SettingsModulePage
      title={t('print.admin.title')}
      description={t('print.admin.settingsDescription')}
    >
      <SettingsError error={settings.error} retry={() => void settings.refetch()} />
      {settings.isPending ? <Loading /> : null}
      {current ? (
        <form
          className='flex max-w-xl flex-col gap-4'
          onSubmit={(event) => {
            event.preventDefault();
            if (dirty) void save();
          }}
        >
          <p className='text-muted-foreground text-sm'>
            {current.company.name
              ? t('print.admin.settings.company', {
                  name: current.company.name,
                  taxId: current.company.taxId || '-',
                })
              : t('print.admin.settings.noCompany')}
          </p>
          {(['address', 'phone', 'email'] as const).map((name) => (
            <div key={name} className='flex flex-col gap-1.5'>
              <Label htmlFor={`print-${name}`}>{t(`print.admin.settings.${name}`)}</Label>
              <Input
                id={`print-${name}`}
                value={value(name)}
                maxLength={name === 'address' ? 500 : name === 'phone' ? 64 : 255}
                onChange={(event) =>
                  setDraft((old) => ({ ...old, [name]: event.target.value }))
                }
              />
            </div>
          ))}
          <PendingButton type='submit' busy={saving} disabled={!dirty} className='self-start'>
            {t('print.admin.settings.save')}
          </PendingButton>
        </form>
      ) : null}
    </SettingsModulePage>
  );
}
