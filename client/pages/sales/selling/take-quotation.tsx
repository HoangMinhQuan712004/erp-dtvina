import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { FileText } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import type { DocumentTypeDescription } from '#components/document-list';
import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Button } from '#components/ui/button';
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  draftOf,
  formatAmount,
  isBlankLine,
  textOf,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { ORDER_KEY, QUOTATION_KEY } from './config.js';
import { TakeChoices, type TakeColumn } from './take-choices.js';

interface DraftAnswer {
  readonly values: Readonly<Record<string, unknown>>;
  readonly lines: Readonly<
    Record<
      string,
      readonly {
        readonly values: Readonly<Record<string, unknown>>;
        readonly source?: { readonly id: string; readonly lineId: string };
      }[]
    >
  >;
}

interface Waiting {
  readonly id: string;
  readonly number?: string;
  readonly customerName?: string;
  readonly transactionDate?: string;
  readonly validTill?: string;
  readonly grandTotal?: number | string;
}

/**
 * "Lấy dòng từ báo giá" beside "Thêm dòng hàng" of an order that is written: the open quotations of the customer (or of every
 * customer while none is chosen), several at once. What is left of each quotation line is added, every row naming the line it comes
 * from, so the quotation's "Đã đặt" follows the order. A line already taken is not taken twice.
 */
export function TakeQuotationLines({
  draft,
  description,
  onChange,
  short,
}: {
  /** The short order: an outline button and the quotations in a table (cards on a phone). */
  readonly short?: boolean;
  readonly draft: CatalogDraft;
  readonly description: DocumentTypeDescription;
  readonly onChange: (draft: CatalogDraft) => void;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const can = useDocumentCan(QUOTATION_KEY, 'view').can;
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const customer = draft.values.customer ?? '';
  const filter = JSON.stringify([
    { field: 'status', op: 'in', value: ['approved', 'active'] },
    { field: 'isLost', op: 'eq', value: false },
    { field: 'isSuperseded', op: 'eq', value: false },
    ...(customer ? [{ field: 'customer', op: 'eq', value: customer }] : []),
  ]);
  const read = useListData<{ data: { items: readonly Waiting[] } }>(
    `documents/${QUOTATION_KEY}/records?filter=${encodeURIComponent(filter)}&limit=30&sort=-transactionDate`,
    { active: can && open, scopes: [`documents/${QUOTATION_KEY}`] },
  );
  if (!can) return null;
  const words = (key: string, values?: Record<string, unknown>): string =>
    t(`sales.screens.take.${key}`, values ?? {});
  const found = read.data?.data.items ?? [];
  const prices = found.some((one) => one.grandTotal !== undefined);
  const column = (
    key: string,
    value: (one: Waiting) => string,
    end?: boolean,
  ): TakeColumn<Waiting> => ({
    key,
    title: t(`shortForms.order.choice.${key}`),
    value,
    end,
  });
  const quotationColumns = [
    column('number', (one) => one.number ?? ''),
    ...(customer
      ? []
      : [column('customer', (one: Waiting) => one.customerName ?? '')]),
    column('date', (one) =>
      one.transactionDate ? dayText(one.transactionDate) : '',
    ),
    column('validTill', (one) => (one.validTill ? dayText(one.validTill) : '')),
    ...(prices
      ? [
          column(
            'total',
            (one: Waiting) =>
              formatAmount(String(one.grandTotal ?? ''), i18n.language),
            true,
          ),
        ]
      : []),
  ];

  const take = async (): Promise<void> => {
    setOpen(false);
    try {
      const taken = new Set(
        (draft.lines.items ?? []).map((row) => row.values.quotationItem),
      );
      let added: LineDraft[] = [];
      let from: Readonly<Record<string, unknown>> = {};
      for (const id of chosen) {
        const { data } = await api.request<{ data: DraftAnswer }>({
          path: `documents/${ORDER_KEY}/draft`,
          method: 'POST',
          json: { sources: [{ type: QUOTATION_KEY, id }] },
        });
        if (!Object.keys(from).length) from = data.values;
        const made = draftOf(description, {
          ...data.values,
          lines: {
            items: (data.lines.items ?? [])
              .map((row) => ({
                ...row.values,
                quotation: row.source?.id ?? id,
                quotationItem: row.source?.lineId ?? '',
              }))
              .filter((row) => !taken.has(textOf(row.quotationItem))),
          },
        });
        added = [...added, ...(made.lines.items ?? [])];
      }
      if (!added.length) {
        toaster.show({ type: 'error', title: words('nothing') });
        return;
      }
      onChange({
        ...draft,
        values: draft.values.customer
          ? draft.values
          : { ...draft.values, customer: textOf(from.customer) },
        lines: {
          ...draft.lines,
          items: [
            ...(draft.lines.items ?? []).filter((row) => !isBlankLine(row)),
            ...added,
          ],
        },
      });
    } catch {
      toaster.show({ type: 'error', title: words('failed') });
    }
  };

  return (
    <>
      <Button
        type='button'
        variant={short ? 'outline' : 'ghost'}
        size='sm'
        className={
          short
            ? 'pointer-coarse:min-h-11'
            : 'text-primary pointer-coarse:min-h-11'
        }
        onClick={() => {
          setChosen([]);
          setOpen(true);
        }}
      >
        <FileText aria-hidden />
        {short ? t('shortForms.order.fromQuotation') : words('button')}
      </Button>
      {open ? (
        <FormDialog
          open
          onClose={() => setOpen(false)}
          size={short ? 'lg' : 'sm'}
          header={
            <OverlayHeader
              lead={<TileLead icon={FileText} tone='blue' />}
              eyebrow={t('sales.screens.order.kind')}
              title={
                short ? t('shortForms.order.fromQuotation') : words('button')
              }
            />
          }
          footer={
            <OverlayFooter
              note={short ? t('shortForms.order.onlyRemaining') : undefined}
              primary={{
                label: short
                  ? t('shortForms.order.takeCount', { count: chosen.length })
                  : words('add'),
                disabled: !chosen.length,
                onClick: () => void take(),
              }}
            />
          }
        >
          <FormSection
            description={
              short && customer
                ? t('shortForms.order.validOfCustomer')
                : words(customer ? 'hintCustomer' : 'hint')
            }
          >
            {found.length === 0 ? (
              <p className='py-4 text-13 text-muted-foreground'>
                {words('empty')}
              </p>
            ) : short ? (
              <TakeChoices
                rows={found}
                columns={quotationColumns}
                chosen={chosen}
                onChosen={setChosen}
              />
            ) : (
              <ul className='divide-y'>
                {found.map((one) => (
                  <li key={one.id}>
                    <label className='flex min-h-11 items-center gap-3 py-2 text-sm'>
                      <input
                        type='checkbox'
                        className='size-4 accent-primary'
                        checked={chosen.includes(one.id)}
                        onChange={(event) =>
                          setChosen(
                            event.target.checked
                              ? [...chosen, one.id]
                              : chosen.filter((id) => id !== one.id),
                          )
                        }
                      />
                      <span className='min-w-0 flex-1'>
                        <span className='block font-medium tabular-nums'>
                          {one.number}
                        </span>
                        {!customer && one.customerName ? (
                          <span className='block text-13 break-words text-muted-foreground'>
                            {one.customerName}
                          </span>
                        ) : null}
                      </span>
                      <span className='text-13 whitespace-nowrap text-muted-foreground tabular-nums'>
                        {one.validTill
                          ? words('validTill', { date: dayText(one.validTill) })
                          : ''}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </FormSection>
        </FormDialog>
      ) : null}
    </>
  );
}
