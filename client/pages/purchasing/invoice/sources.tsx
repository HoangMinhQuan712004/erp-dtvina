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

import type { CatalogDraft, LineDraft } from '../../catalogs/form-model.js';

export interface SourceLine {
  readonly id: string;
  readonly itemCode: string;
  readonly itemName?: string;
  readonly uom: string;
  readonly conversionFactor: number;
  readonly qty: number;
  readonly rate?: number;
  readonly orderId?: string | null;
  readonly orderLineId?: string | null;
  readonly itemTaxTemplate?: string | null;
}

export interface SourceDocument {
  readonly id: string;
  readonly number: string;
  readonly postingDate?: string;
  readonly transactionDate?: string;
  readonly currency: string;
  readonly taxesAndCharges?: string | null;
  readonly lines: readonly SourceLine[];
}

export interface Sources {
  readonly receipts: readonly SourceDocument[];
  readonly orders: readonly SourceDocument[];
}

export interface Picked {
  readonly kind: 'receipt' | 'order';
  readonly document: SourceDocument;
}

const textOf = (value: unknown): string =>
  typeof value === 'number' ? String(value) : ((value as string | null) ?? '');

/** The rows an invoice takes from the chosen receipts and orders, each linked to the row it came from. */
export function linesFrom(picked: readonly Picked[]): LineDraft[] {
  return picked.flatMap(({ kind, document }) =>
    document.lines.map((line): LineDraft => ({
      key: `src-${line.id}`,
      values: {
        itemCode: line.itemCode,
        itemName: line.itemName ?? '',
        uom: line.uom,
        conversionFactor: textOf(line.conversionFactor || 1),
        qty: textOf(line.qty),
        rate: textOf(line.rate),
        itemTaxTemplate: textOf(line.itemTaxTemplate),
        ...(kind === 'receipt'
          ? {
              purchaseReceipt: document.id,
              purchaseReceiptItem: line.id,
              purchaseOrder: textOf(line.orderId),
              purchaseOrderItem: textOf(line.orderLineId),
            }
          : { purchaseOrder: document.id, purchaseOrderItem: line.id }),
      },
    })),
  );
}

/**
 * The draft with the chosen sources taken in: their rows replace empty rows, goods do not enter stock a second time and
 * what was paid ahead comes off.
 */
export function withSources(
  draft: CatalogDraft,
  supplier: Readonly<Record<string, string>>,
  picked: readonly Picked[],
): CatalogDraft {
  const added = linesFrom(picked);
  const held = (draft.lines.items ?? []).filter((row) => row.values.itemCode);
  const taken = new Set(held.map((row) => row.key));
  const first = picked[0]?.document;
  return {
    ...draft,
    values: {
      ...draft.values,
      ...supplier,
      ...(first?.currency ? { currency: first.currency } : {}),
      updateStock: 'false',
      setWarehouse: '',
      allocateAdvancesAutomatically: 'true',
      onlyIncludeAllocatedPayments: 'true',
    },
    lines: {
      ...draft.lines,
      items: [...held, ...added.filter((row) => !taken.has(row.key))],
    },
  };
}

/** What of a supplier's receipts and orders no invoice took. */
export function useSupplierSources(supplier: string): Sources | undefined {
  const read = useListData<{ data: Sources }>(
    `purchasing/invoices/sources?supplier=${encodeURIComponent(supplier)}`,
    { active: Boolean(supplier) },
  );
  return supplier ? read.data?.data : undefined;
}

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
      : sources.orders
          .filter((one) => one.id === order)
          .map((document) => ({ kind: 'order', document }));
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
