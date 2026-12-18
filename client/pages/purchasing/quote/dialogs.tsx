/** The two questions asked before a command: whom to email, and the warehouse an order receives into. */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { Mail, Warehouse } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { DocField } from '#components/document-form';
import type { DocumentTypeDescription } from '#components/document-list';
import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Input } from '#components/ui/input';
import { Textarea } from '#components/ui/textarea';
import { announceDataChange } from '#hooks/use-data-changes';
import { useListData } from '#hooks/use-list-data';
import { settleSubmission } from '#hooks/use-submissions';

import { DocControl } from '../../accounting/payments/doc-control.js';
import { ORDER_KEY } from '../config.js';
import { RFQ_KEY, rfqViewPath, type RfqSupplierRow } from './model.js';

export function SendDialog({
  recordId,
  subject: initialSubject,
  message: initialMessage,
  rows,
  onClose,
  onDone,
}: {
  readonly recordId: string;
  readonly subject: string;
  readonly message: string;
  readonly rows: readonly RfqSupplierRow[];
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  // Those not yet written to; with all written, the ones marked to be sent.
  const [chosen, setChosen] = useState<readonly string[]>(() => {
    const marked = rows.filter((row) => row.sendEmail && row.email);
    const fresh = marked.filter((row) => !row.emailSentAt);
    return (fresh.length ? fresh : marked).map((row) => row.rowId);
  });
  const [subject, setSubject] = useState(initialSubject);
  const [message, setMessage] = useState(initialMessage);
  const [busy, setBusy] = useState(false);

  const send = async (): Promise<void> => {
    const path = `${rfqViewPath(recordId)}/send`;
    const body = {
      supplierRows: chosen,
      ...(subject.trim() ? { subject: subject.trim() } : {}),
      ...(message.trim() ? { message: message.trim() } : {}),
    };
    setBusy(true);
    try {
      const sent = await submission.run({ path, body }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      if (!sent) return;
      announceDataChange({ scopes: [`documents/${RFQ_KEY}`] });
      toaster.show({
        type: 'success',
        title: t('purchasingQuotes.send.done', { count: chosen.length }),
      });
      onDone();
    } catch (error) {
      settleSubmission(submission, error);
      const found = error as {
        reason?: string;
        metadata?: Record<string, unknown>;
      } | null;
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${found?.reason ?? ''}`, {
          ...found?.metadata,
          defaultValue: t('purchasingQuotes.send.failed'),
        }),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormDialog
      open
      onClose={onClose}
      size='sm'
      header={
        <OverlayHeader
          lead={<TileLead icon={Mail} tone='blue' />}
          title={t('purchasingQuotes.send.title')}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t('purchasingQuotes.send.button', { count: chosen.length }),
            disabled: !chosen.length || busy,
            onClick: () => void send(),
          }}
        />
      }
    >
      <FormSection description={t('purchasingQuotes.send.hint')}>
        <ul className='divide-y'>
          {rows.map((row) => (
            <li key={row.rowId}>
              <label className='flex min-h-11 items-center gap-3 py-2 text-sm'>
                <input
                  type='checkbox'
                  className='size-4 accent-primary'
                  disabled={!row.email}
                  checked={chosen.includes(row.rowId)}
                  onChange={(event) =>
                    setChosen(
                      event.target.checked
                        ? [...chosen, row.rowId]
                        : chosen.filter((id) => id !== row.rowId),
                    )
                  }
                />
                <span className='min-w-0 flex-1'>
                  <span className='block font-medium break-words'>
                    {row.supplier?.name}
                  </span>
                  <span className='block text-13 break-all text-muted-foreground'>
                    {row.email ?? t('purchasingQuotes.rfq.noEmail')}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <DocField
          name='subject'
          label={t('purchasingDocs.rfq.fields.subject')}
          htmlFor='rfq-send-subject'
        >
          <Input
            id='rfq-send-subject'
            maxLength={255}
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
          />
        </DocField>
        <DocField
          name='message'
          label={t('purchasingDocs.rfq.fields.messageToSupplier')}
          htmlFor='rfq-send-message'
        >
          <Textarea
            id='rfq-send-message'
            rows={4}
            maxLength={10_000}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
          />
        </DocField>
      </FormSection>
    </FormDialog>
  );
}

/** Asked only when a line has no warehouse of its own (server `needsWarehouse`). */
export function WarehouseDialog({
  onClose,
  onPick,
}: {
  readonly onClose: () => void;
  readonly onPick: (warehouse: string) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const [warehouse, setWarehouse] = useState('');
  const field = useListData<{ data: DocumentTypeDescription }>(
    `documents/${ORDER_KEY}`,
  ).data?.data.fields.find((one) => one.name === 'setWarehouse');
  if (!field) return null;
  return (
    <FormDialog
      open
      onClose={onClose}
      size='sm'
      header={
        <OverlayHeader
          lead={<TileLead icon={Warehouse} tone='blue' />}
          title={t('purchasingQuotes.warehouse.title')}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t('purchasingQuotes.warehouse.confirm'),
            disabled: !warehouse,
            onClick: () => onPick(warehouse),
          }}
        />
      }
    >
      <FormSection description={t('purchasingQuotes.warehouse.hint')}>
        <DocField
          name='warehouse'
          label={t('purchasingScreens.warehouse')}
          required
          htmlFor='quote-order-warehouse'
        >
          <DocControl
            docType={ORDER_KEY}
            field={field}
            id='quote-order-warehouse'
            label={t('purchasingScreens.warehouse')}
            value={warehouse}
            onChange={setWarehouse}
            head={{}}
            clearable={false}
          />
        </DocField>
      </FormSection>
    </FormDialog>
  );
}
