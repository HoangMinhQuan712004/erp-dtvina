import { useApiClient, useToaster } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { SlidersHorizontal } from 'lucide-react';
import { useId, useState, type ReactElement } from 'react';
import { useNavigate, useResolvedPath } from 'react-router';

import { FeedbackForm } from '#components/feedback-form';
import { Loading } from '#components/loading';
import { OverlayHeader, TileLead } from '#components/overlay';
import { RouteDialog } from '#components/route-dialog';
import { Input } from '#components/ui/input';
import { Label } from '#components/ui/label';

import { useSettingsData } from '../hooks.js';
import { SettingsError } from '../shared.js';

interface ExcelSettings {
  readonly maxImportRows: number;
  readonly fileDays: number;
}

/**
 * Giới hạn nhập (`/excel/settings`, a dialog over the history of Nhập và xuất Excel; docs/design/lam-lai-chung-tu.md,
 * mục 5.1): the most rows one import takes. It was a tab of its own for one number. Anyone who may read the module sees
 * the value; only `erp.excel` › update changes it.
 */
export default function ExcelLimitsDialog(): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const navigate = useNavigate();
  const parent = useResolvedPath('..').pathname;
  const id = useId();
  const canUpdate = useCan({
    resource: { type: 'settings', id: 'erp.excel' },
    action: 'update',
  }).can;
  const request = useSettingsData<{ data: ExcelSettings }>('excel/settings');
  const [draft, setDraft] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const current = request.data?.data;
  const value = draft ?? (current ? String(current.maxImportRows) : '');
  const parsed = Number(value);
  const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= 50_000;
  const close = () => void navigate(parent, { replace: true });
  const save = async () => {
    if (!valid || !canUpdate) return;
    setBusy(true);
    setError(undefined);
    try {
      await api.request({
        path: 'excel/settings',
        method: 'PUT',
        json: { maxImportRows: parsed },
      });
      toaster.show({ type: 'success', title: t('chungTu.excelLimits.saved') });
      close();
    } catch (next) {
      setError(next);
    } finally {
      setBusy(false);
    }
  };
  const title = t('chungTu.excelLimits.title');
  return (
    <RouteDialog
      title={title}
      size='md'
      description={t('chungTu.excelLimits.description')}
      header={
        <OverlayHeader
          lead={<TileLead icon={SlidersHorizontal} tone='teal' />}
          title={title}
          description={t('chungTu.excelLimits.description')}
        />
      }
      status={
        canUpdate
          ? {
              primary: {
                label: t('chungTu.excelLimits.save'),
                form: `${id}-form`,
                busy,
                disabled: !valid || draft === undefined,
                pendingLabel: t('settings.saving'),
              },
              changed:
                draft === undefined ? [] : [t('chungTu.excelLimits.maxRows')],
              onUndo: () => setDraft(undefined),
              errorCount: valid ? 0 : 1,
              onCancel: close,
            }
          : undefined
      }
      closeTo={parent}
    >
      {request.error ? (
        <SettingsError error={request.error} retry={request.reload} />
      ) : !current ? (
        <Loading />
      ) : (
        <FeedbackForm
          id={`${id}-form`}
          noValidate
          submitting={busy}
          values={() => ({ value })}
          savedValues={{ value: String(current.maxImportRows) }}
          error={error}
          errorContent={error ? t('excel.errors.generic') : undefined}
          className='flex flex-col gap-4'
          onSubmit={(event) => {
            event.preventDefault();
            return save();
          }}
        >
          <div className='flex flex-col gap-1.5'>
            <Label htmlFor={`${id}-rows`}>
              {t('chungTu.excelLimits.maxRows')}
            </Label>
            <Input
              id={`${id}-rows`}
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
                ? t('chungTu.excelLimits.hint')
                : t('chungTu.excelLimits.invalid')}
            </p>
          </div>
          <p className='text-sm text-muted-foreground'>
            {t('chungTu.excelLimits.files', {
              days: new Intl.NumberFormat(i18n.language).format(
                current.fileDays,
              ),
            })}
          </p>
        </FeedbackForm>
      )}
    </RouteDialog>
  );
}
