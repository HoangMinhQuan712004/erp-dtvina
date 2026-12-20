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
import { useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';

import type { CatalogDraft } from '../../catalogs/form-model.js';
import {
  textOf,
  useSupplierSources,
  withSources,
  type Picked,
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
  return async (picked: readonly Picked[], supplierId: string) => {
    const { data } = await api.request<{ data: Record<string, unknown> }>({
      path: `documents/supplier/records/${encodeURIComponent(supplierId)}`,
    });
    const next = withSources(
      draft(),
      {
        supplier: supplierId,
        supplierName: textOf(data.name),
        taxId: textOf(data.taxId),
        paymentTermsTemplate: textOf(data.paymentTerms),
        taxCategory: textOf(data.taxCategory),
      },
      picked,
    );
    commit(next);
    const template = textOf(picked[0]?.document.taxesAndCharges);
    if (template && template !== draft().values.taxesAndCharges)
      change({
        ...draft(),
        values: { ...draft().values, taxesAndCharges: template },
      });
  };
}

/** `?receipt=<id>[,<id>]` or `?order=<id>`: the new invoice starts with what they still have to be invoiced. */
export function SourcesFromAddress(apply: Apply): null {
  const [params] = useSearchParams();
  const receipts = (params.get('receipt') ?? '').split(',').filter(Boolean);
  const order = params.get('order') ?? '';
  const first = receipts[0] ?? order;
  const record = useListData<{ data: Record<string, unknown> }>(
    `documents/${receipts.length ? 'purchaseReceipt' : 'purchaseOrder'}/records/${encodeURIComponent(first)}`,
    { active: Boolean(first) },
  );
  const supplier = textOf(record.data?.data.supplier);
  const sources = useSupplierSources(supplier);
  const run = useApply(apply);
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !sources) return;
    done.current = true;
    const picked: Picked[] = receipts.length
      ? sources.receipts
          .filter((one) => receipts.includes(one.id))
          .map((document) => ({ kind: 'receipt', document }))
      : [
          // What the order already received is invoiced from its receipts, the rest from the order itself.
          ...sources.receipts
            .filter((one) => one.lines.some((line) => line.orderId === order))
            .map(
              (document): Picked => ({
                kind: 'receipt',
                document: {
                  ...document,
                  lines: document.lines.filter(
                    (line) => line.orderId === order,
                  ),
                },
              }),
            ),
          ...sources.orders
            .filter((one) => one.id === order)
            .map((document): Picked => ({ kind: 'order', document })),
        ];
    if (picked.length) void run(picked, supplier);
  });
  return null;
}

/** "Lấy từ phiếu nhận": the supplier's receipts and orders still to be invoiced, several at once. */
export function TakeSources({
  supplier,
  ...apply
}: Apply & { readonly supplier: string }): ReactElement | null {
  const { t } = useTranslation();
  const sources = useSupplierSources(supplier);
  const run = useApply(apply);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const taken = new Set(
    (apply.draft().lines.items ?? []).map((row) => row.key),
  );
  const free = (kind: Picked['kind'], documents: readonly SourceDocument[]) =>
    documents
      .filter((one) => one.lines.some((line) => !taken.has(`src-${line.id}`)))
      .map((document): Picked => ({ kind, document }));
  const found = sources
    ? [...free('receipt', sources.receipts), ...free('order', sources.orders)]
    : [];
  if (!found.length) return null;
  const words = (key: string) => t(`purchasingScreens.invoice.sources.${key}`);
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
                    found.filter((one) => chosen.includes(one.document.id)),
                    supplier,
                  );
                },
              }}
            />
          }
        >
          <FormSection description={words('hint')}>
            <ul className='divide-y'>
              {found.map(({ kind, document }) => (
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
                        {words(kind)}
                      </span>
                    </span>
                    <span className='text-13 text-muted-foreground tabular-nums'>
                      {dayText(
                        (
                          document.postingDate ??
                          document.transactionDate ??
                          ''
                        ).slice(0, 10),
                      )}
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
