import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { Loading } from '#components/loading';
import { PendingButton } from '#components/pending-button';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';

import { useSettingsData } from '../hooks.js';
import { SettingsModulePage } from '../settings-module-page.js';
import { SettingsError } from '../shared.js';

interface ExcelSettings {
  readonly maxImportRows: number;
  readonly fileDays: number;
}

/** System settings → Nhập và xuất Excel → Cài đặt: the most rows one import takes (permissions.md, "Mặc định tối đa"). */
export default function ExcelAdminSettings(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const canUpdate = useCan({
    resource: { type: 'settings', id: 'erp.excel' },
    action: 'update',
  }).can;
  const request = useSettingsData<{ data: ExcelSettings }>('excel/settings');
  const [draft, setDraft] = useState<string>();
  const [saving, setSaving] = useState(false);
  const current = request.data?.data;
  const value = draft ?? (current ? String(current.maxImportRows) : '');
  const parsed = Number(value);
  const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= 50_000;
  const save = async () => {
    setSaving(true);
    try {
      await api.request({
        path: 'excel/settings',
        method: 'PUT',
        json: { maxImportRows: parsed },
      });
      setDraft(undefined);
      request.reload();
      toaster.show({ type: 'success', title: t('excel.admin.saved') });
    } catch {
      toaster.show({ type: 'error', title: t('excel.errors.generic') });
    } finally {
      setSaving(false);
    }
  };
  return (
    <SettingsModulePage
      title={t('excel.admin.title')}
      description={t('excel.admin.settingsDescription')}
    >
      <SettingsError error={request.error} retry={request.reload} />
      {!current && !request.error ? <Loading /> : null}
      {current ? (
        <form
          className='flex max-w-md flex-col gap-4'
          onSubmit={(event) => {
            event.preventDefault();
            if (valid && canUpdate) void save();
          }}
        >
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor='excel-max-rows'>{t('excel.admin.maxRows')}</Label>
            <Input
              id='excel-max-rows'
              inputMode='numeric'
              value={value}
              disabled={!canUpdate}
              aria-invalid={!valid || undefined}
              onChange={(event) =>
                setDraft(event.target.value.replace(/\D/gu, ''))
              }
            />
            <p
              className={
                valid
                  ? 'text-sm text-muted-foreground'
                  : 'text-sm text-destructive'
              }
            >
              {valid
                ? t('excel.admin.maxRowsHint')
                : t('excel.admin.maxRowsInvalid')}
            </p>
          </div>
          <p className='text-sm text-muted-foreground'>
            {t('excel.admin.fileDays', {
              days: new Intl.NumberFormat(i18n.language).format(
                current.fileDays,
              ),
            })}
          </p>
          {canUpdate ? (
            <PendingButton
              type='submit'
              busy={saving}
              disabled={!valid || draft === undefined}
              className='self-start'
            >
              {t('excel.admin.save')}
            </PendingButton>
          ) : null}
        </form>
      ) : null}
    </SettingsModulePage>
  );
}
