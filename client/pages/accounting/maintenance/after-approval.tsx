import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';

import { DocSwitchField } from '#components/document-form';
import { recordPath } from '#components/record-page/model';
import { Button } from '#components/ui/button';
import { Textarea } from '#components/ui/textarea';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

/**
 * A field ERPNext marks `allow_on_submit` (asset.json `maintenance_required`, asset_maintenance_log.json `actions_performed`) on a
 * record that is already approved: ERPNext shows it as an ordinary input on the submitted form. It has its own save (a PATCH of that
 * one field, which the server's `afterApproval` accepts); a refusal leaves the value as typed.
 */
export function AfterApprovalField({
  type,
  recordId,
  name,
  kind,
  label,
  stored,
  disabled,
  onReload,
}: {
  readonly type: string;
  readonly recordId: string;
  readonly name: string;
  readonly kind: 'switch' | 'text';
  readonly label: string;
  /** The saved value: `'true'` or `'false'` for a switch. */
  readonly stored: string;
  readonly disabled?: boolean;
  readonly onReload?: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [held, setHeld] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState(stored);
  if (seen !== stored) {
    setSeen(stored);
    setHeld(undefined);
  }
  const current = held ?? stored;
  const changed = current !== stored;

  async function save(next: string): Promise<void> {
    if (busy) return;
    setBusy(true);
    const path = recordPath(type, recordId);
    const json = {
      values: { [name]: kind === 'switch' ? next === 'true' : next },
    };
    try {
      const done = await submission.run({ path, body: json }, (key, signal) =>
        api
          .request({
            path,
            method: 'PATCH',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!done) return;
      toaster.show({
        type: 'success',
        title: t('accounting.maintenanceCommon.afterApprovalSaved'),
      });
      announceDataChange({ scopes: [`documents/${type}`] });
      onReload?.();
    } catch (error) {
      settleSubmission(submission, error);
      setHeld(undefined);
      toaster.show({
        type: 'error',
        title: t('accounting.maintenanceCommon.afterApprovalFailed'),
      });
    } finally {
      setBusy(false);
    }
  }

  if (kind === 'switch')
    return (
      <DocSwitchField
        name={name}
        label={label}
        checked={current === 'true'}
        disabled={disabled || busy}
        onCheckedChange={(checked) => {
          const next = checked ? 'true' : 'false';
          setHeld(next);
          void save(next);
        }}
      />
    );
  return (
    <div className='grid gap-2' data-doc-field={name}>
      <label className='text-sm font-medium' htmlFor={`after-${name}`}>
        {label}
      </label>
      <Textarea
        id={`after-${name}`}
        rows={4}
        value={current}
        disabled={disabled || busy}
        onChange={(event) => setHeld(event.target.value)}
      />
      {changed ? (
        <div>
          <Button
            type='button'
            size='sm'
            disabled={busy}
            onClick={() => void save(current)}
          >
            {t('accounting.maintenanceCommon.update')}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
