import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { PackagePlus } from 'lucide-react';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Button } from '#components/ui/button';
import { dayText } from '#lib/day-text';

import type { CatalogDraft } from '../../catalogs/form-model.js';
import {
  textOf,
  useCustomerSources,
  withSources,
  type SourceDocument,
} from './source-lines.js';

interface Apply {
  readonly draft: () => CatalogDraft;
  /** Takes the draft as it is, without filling anything from the catalogs (the source's price stands). */
  readonly commit: (draft: CatalogDraft) => void;
  /** Takes the draft and fills what follows from the change (the tax rows of a template). */
  readonly change: (draft: CatalogDraft) => void;
}

function useApply({ draft, commit, change }: Apply) {
  const api = useApiClient();
  return async (picked: readonly SourceDocument[], customerId: string) => {
    const { data } = await api.request<{ data: Record<string, unknown> }>({
      path: `documents/customer/records/${encodeURIComponent(customerId)}`,
    });
    const next = withSources(
      draft(),
      {
        customer: customerId,
        customerName: textOf(data.name),
        taxId: textOf(data.taxId),
        paymentTermsTemplate: textOf(data.paymentTerms),
        taxCategory: textOf(data.taxCategory),
      },
      picked,
    );
    commit(next);
    const template = textOf(picked[0]?.taxesAndCharges);
    if (template && template !== draft().values.taxesAndCharges)
      change({
        ...draft(),
        values: { ...draft().values, taxesAndCharges: template },
      });
  };
}

/**
 * `?source=salesOrder:<id>` or `?source=deliveryNote:<id>` ("Tạo ▾" on an order or a note): the new invoice starts with what that document
 * still has to bill, and the customer is its own.
 */
export function SalesSourcesFromAddress(apply: Apply): null {
  const [params] = useSearchParams();
  const from = params.get('source') ?? '';
  const sources = useCustomerSources(
    `from=${encodeURIComponent(from)}`,
    /^(salesOrder|deliveryNote):/u.test(from),
  );
  const run = useApply(apply);
  const doneRef = useRef(false);
  useEffect(() => {
    if (doneRef.current || !sources) return;
    const picked = [...sources.notes, ...sources.orders];
    doneRef.current = true;
    const customer = picked[0]?.customer;
    if (picked.length && customer) void run(picked, customer);
  });
  return null;
}

/** "Lấy dòng từ": the customer's delivery notes and orders still to be billed, several at once. */
export function TakeSalesSources({
  customer,
  ...apply
}: Apply & { readonly customer: string }): ReactElement | null {
  const { t } = useTranslation();
  const sources = useCustomerSources(
    `customer=${encodeURIComponent(customer)}`,
    Boolean(customer),
  );
  const run = useApply(apply);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const taken = new Set(
    (apply.draft().lines.items ?? []).map((row) => row.key),
  );
  const found = sources
    ? [...sources.notes, ...sources.orders].filter((one) =>
        one.lines.some((line) => !taken.has(`src-${line.id}`)),
      )
    : [];
  if (!found.length) return null;
  const words = (key: string) => t(`sales.screens.invoice.sources.${key}`);
  return (
    <div>
      <Button
        type='button'
        variant='outline'
        size='sm'
        className='pointer-coarse:min-h-11'
        onClick={() => {
          setChosen([]);
          setOpen(true);
        }}
      >
        <PackagePlus aria-hidden />
        {words('take')}
      </Button>
      {open ? (
        <FormDialog
          open
          onClose={() => setOpen(false)}
          size='sm'
          header={
            <OverlayHeader
              lead={<TileLead icon={PackagePlus} tone='teal' />}
              eyebrow={words('eyebrow')}
              title={words('take')}
            />
          }
          footer={
            <OverlayFooter
              primary={{
                label: words('add'),
                disabled: !chosen.length,
                onClick: () => {
                  setOpen(false);
                  void run(
                    found.filter((one) => chosen.includes(one.id)),
                    customer,
                  );
                },
              }}
            />
          }
        >
          <FormSection description={words('hint')}>
            <ul className='divide-y'>
              {found.map((document) => (
                <li key={document.id}>
                  <label className='flex min-h-11 items-center gap-3 py-2 text-sm'>
                    <input
                      type='checkbox'
                      className='size-4 accent-primary'
                      checked={chosen.includes(document.id)}
                      onChange={(event) =>
                        setChosen(
                          event.target.checked
                            ? [...chosen, document.id]
                            : chosen.filter((id) => id !== document.id),
                        )
                      }
                    />
                    <span className='min-w-0 flex-1'>
                      <span className='block font-medium tabular-nums'>
                        {document.number}
                      </span>
                      <span className='block text-13 text-muted-foreground'>
                        {words(document.kind)}
                        {', '}
                        {t('sales.screens.invoice.sources.lines', {
                          count: document.lines.length,
                        })}
                      </span>
                    </span>
                    <span className='text-13 text-muted-foreground tabular-nums'>
                      {dayText((document.date ?? '').slice(0, 10))}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </FormSection>
        </FormDialog>
      ) : null}
    </div>
  );
}
