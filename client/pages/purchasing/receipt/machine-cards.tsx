/**
 * The "Thiết bị" tab of a confirmed receipt (de-bai-noi-phan-he.md B4, mock noi-4): the draft card of each machine,
 * completed in the table, and one button that puts them into use. Every edit is the card's own update, so who may not
 * change a card only reads it (the server refuses).
 */
import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useState, type ReactElement } from 'react';
import { Link } from 'react-router';

import { DatePicker } from '#components/date-picker';
import type { DocumentTypeDescription } from '#components/document-list';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';
import { settleSubmission } from '#hooks/use-submissions';
import { useListData } from '#hooks/use-list-data';
import { announceDataChange } from '#hooks/use-data-changes';
import { dayText } from '#lib/day-text';

import { PersonCell } from '../../accounting/assets/people.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import { today } from '../../accounting/invoices/draft.js';

interface Card {
  readonly id: string;
  readonly number?: string | null;
  readonly assetName?: string | null;
  readonly status?: string;
  readonly serialNumber?: string | null;
  readonly location?: string | null;
  readonly custodian?: string | null;
  readonly availableForUseDate?: string | null;
}

const text = (value: unknown): string =>
  typeof value === 'string' ? value : '';

export function MachineCards({
  receiptId,
}: {
  readonly receiptId: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  const toaster = useToaster();
  const [busy, setBusy] = useState(false);
  // What the person typed and the list has not read back yet.
  const [typed, setTyped] = useState<Record<string, Partial<Card>>>({});
  const filter = JSON.stringify([
    { field: 'purchaseReceipt', op: 'eq', value: receiptId },
  ]);
  const read = useListData<{ data: { items: Card[] } }>(
    `documents/asset/records?filter=${encodeURIComponent(filter)}&limit=50`,
    { active: Boolean(receiptId), scopes: ['documents/asset'] },
  );
  const described = useListData<{ data: DocumentTypeDescription }>(
    'documents/asset',
  );
  const location = described.data?.data.fields.find(
    (field) => field.name === 'location',
  );
  const cards = (read.data?.data.items ?? [])
    .filter((card) => card.status !== 'cancelled')
    .map((card) => ({ ...card, ...typed[card.id] }));
  const waiting = cards.filter((card) => card.status === 'draft');

  const send = async (
    path: string,
    method: 'PATCH' | 'POST',
    body: object,
  ): Promise<void> => {
    try {
      await submission.run({ path, body }, (key, signal) =>
        api
          .request({
            path,
            method,
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
    } catch (error) {
      settleSubmission(submission, error);
      throw error;
    }
  };
  const record = (id: string): string =>
    `documents/asset/records/${encodeURIComponent(id)}`;
  const failed = (error: unknown, name: string): void => {
    toaster.show({
      type: 'error',
      title: name,
      description: error instanceof Error ? error.message : String(error),
    });
  };
  const save = async (card: Card, name: keyof Card, value: string) => {
    setTyped((held) => ({
      ...held,
      [card.id]: { ...held[card.id], [name]: value },
    }));
    try {
      await send(record(card.id), 'PATCH', {
        values: { [name]: value || null },
      });
      announceDataChange({ scopes: ['documents/asset'] });
    } catch (error) {
      failed(error, text(card.number));
    }
  };
  // One card after the other: a card that fails leaves the others done.
  const use = async (): Promise<void> => {
    setBusy(true);
    for (const card of waiting)
      try {
        if (!card.availableForUseDate)
          await send(record(card.id), 'PATCH', {
            values: { availableForUseDate: today() },
          });
        await send(`${record(card.id)}/transitions/submit`, 'POST', {});
      } catch (error) {
        failed(error, text(card.number));
      }
    announceDataChange({ scopes: ['documents/asset'] });
    setBusy(false);
  };

  const columns = [
    'machine',
    'serial',
    'location',
    'custodian',
    'start',
    'state',
  ] as const;
  const missing = waiting.filter(
    (card) => !card.serialNumber && !card.custodian,
  ).length;

  return (
    <div data-slot='receipt-machine-cards' className='grid min-w-0 gap-3 pt-2'>
      <div className='overflow-x-auto rounded-xl border'>
        <table className='w-full min-w-[52rem] text-sm'>
          <thead className='bg-muted/60 text-xs text-muted-foreground'>
            <tr className='h-9'>
              {columns.map((column) => (
                <th
                  key={column}
                  className='border-r border-(--table-column-line) px-3 text-left font-semibold last:border-r-0'
                >
                  {t(`receiptShort.cards.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cards.map((card) => {
              const draft = card.status === 'draft';
              const cell =
                'border-r border-(--table-column-line) px-3 py-2 align-middle last:border-r-0';
              return (
                <tr key={card.id} className='border-t'>
                  <td className={cell}>
                    <span className='block font-medium'>{card.assetName}</span>
                    <Link
                      to={`/accounting/assets/${encodeURIComponent(card.id)}`}
                      className='text-13 text-primary pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center'
                    >
                      {card.number}
                    </Link>
                  </td>
                  <td className={cell}>
                    {draft ? (
                      <Input
                        aria-label={t('receiptShort.cards.serial')}
                        defaultValue={text(card.serialNumber)}
                        maxLength={64}
                        className='pointer-coarse:h-11'
                        onBlur={(event) => {
                          const next = event.target.value.trim();
                          if (next !== text(card.serialNumber))
                            void save(card, 'serialNumber', next);
                        }}
                      />
                    ) : (
                      card.serialNumber
                    )}
                  </td>
                  <td className={cell}>
                    {location ? (
                      <DocControl
                        docType='asset'
                        field={location}
                        id={`card-${card.id}-location`}
                        label={t('receiptShort.cards.location')}
                        value={text(card.location)}
                        onChange={(next) => void save(card, 'location', next)}
                        head={{}}
                        disabled={!draft}
                        className='w-full min-w-0'
                        clamp={2}
                      />
                    ) : null}
                  </td>
                  <td className={cell}>
                    <PersonCell
                      source='documents/asset/options/custodian'
                      id={`card-${card.id}-custodian`}
                      label={t('receiptShort.cards.custodian')}
                      value={text(card.custodian)}
                      placeholder={t('receiptShort.cards.pickPerson')}
                      onChange={
                        draft
                          ? (next) => void save(card, 'custodian', next)
                          : undefined
                      }
                    />
                  </td>
                  <td className={cell}>
                    {draft ? (
                      <DatePicker
                        id={`card-${card.id}-start`}
                        label={t('receiptShort.cards.start')}
                        value={text(card.availableForUseDate) || today()}
                        onChange={(next) =>
                          void save(card, 'availableForUseDate', next)
                        }
                        clearable={false}
                        className='w-full min-w-0'
                      />
                    ) : card.availableForUseDate ? (
                      dayText(card.availableForUseDate)
                    ) : null}
                  </td>
                  <td className={cell}>
                    <span
                      className={
                        draft
                          ? 'rounded-md bg-tone-amber-surface px-2 py-1 text-13 text-tone-amber-foreground'
                          : 'rounded-md bg-muted px-2 py-1 text-13'
                      }
                    >
                      {t(
                        draft
                          ? 'receiptShort.cards.waiting'
                          : 'receiptShort.cards.used',
                      )}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {waiting.length ? (
        <div className='flex flex-wrap items-center justify-between gap-3'>
          <span className='text-13 text-muted-foreground'>
            {missing ? t('receiptShort.cards.missing', { count: missing }) : ''}
          </span>
          <Button
            type='button'
            variant='outline'
            className='text-primary pointer-coarse:h-11'
            disabled={busy}
            onClick={() => void use()}
          >
            {t('receiptShort.cards.use', { count: waiting.length })}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
