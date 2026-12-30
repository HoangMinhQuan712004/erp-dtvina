import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { FileText } from 'lucide-react';
import { useState, type ComponentProps, type ReactElement } from 'react';
import { Link } from 'react-router';

import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Button } from '#components/ui/button';
import { buildListPath, useListData } from '#hooks/use-list-data';
import { dayText } from '#lib/day-text';
import { useFeatureOff } from '#lib/features';

import {
  draftOf,
  formatAmount,
  isBlankLine,
  textOf,
  type LineDraft,
} from '../../../pages/catalogs/form-model.js';
import {
  TakeChoices,
  type TakeColumn,
} from '../../../pages/sales/selling/take-choices.js';
import { TakeQuotationLines } from '../../../pages/sales/selling/take-quotation.js';
import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  quotationsOf,
  type OpenQuotation,
  type QuotationsShown,
} from './quotations.js';

type Props = Omit<ComponentProps<typeof TakeQuotationLines>, 'short'> & {
  /** The saved order being written; nothing for a new one. */
  readonly orderId: string;
};

/**
 * "Lấy hàng từ báo giá" of the short form of a sales order (`client/pages/sales/selling/fields.tsx`): offers a quotation only while
 * something of it is left, and says which one the lines came from, or which order has them already.
 */
export function QuotationLines({ orderId, ...props }: Props): ReactElement {
  const ours = useFeatureOff('dtvPapers');
  // The list of one customer's quotations; with nobody chosen, the core's box looks through everybody's.
  return ours && props.draft.values.customer ? (
    <OfCustomer orderId={orderId} {...props} />
  ) : (
    <TakeQuotationLines short {...props} />
  );
}

function OfCustomer({
  draft,
  description,
  onChange,
  orderId,
}: Props): ReactElement | null {
  const { t } = useTranslation();
  const can = useDocumentCan('quotation', 'view').can;
  const [open, setOpen] = useState(false);
  const read = useListData<{ data: readonly OpenQuotation[] }>(
    buildListPath('dtv/orders/quotations', {
      customer: draft.values.customer,
      except: orderId,
    }),
    { active: can, scopes: ['documents/quotation', 'documents/salesOrder'] },
  );
  if (!can || !read.data) return null;
  const rows = (draft.lines.items ?? []).filter((row) => !isBlankLine(row));
  const shown = quotationsOf(read.data.data, rows);
  return (
    <>
      <Said shown={shown} />
      {shown.offered.length ? (
        <Button
          type='button'
          variant='outline'
          size='sm'
          className='pointer-coarse:min-h-11'
          onClick={() => setOpen(true)}
        >
          <FileText aria-hidden />
          {t(
            rows.length
              ? 'dtvOrder.quotations.more'
              : 'dtvOrder.quotations.take',
          )}
        </Button>
      ) : null}
      {open ? (
        <Choose
          offered={shown.offered}
          draft={draft}
          description={description}
          onChange={onChange}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

/** "Đã lấy từ BG-…", or, with nothing left to offer, the orders that have it all. */
function Said({
  shown: { taken, spent, offered },
}: {
  readonly shown: QuotationsShown;
}): ReactElement | null {
  const { t } = useTranslation();
  if (taken.length)
    return (
      <span className='text-13 text-muted-foreground'>
        {t('dtvOrder.quotations.taken', {
          numbers: taken.map((one) => one.number ?? '').join(', '),
        })}
      </span>
    );
  const [first] = spent;
  if (offered.length || !first) return null;
  return (
    <span className='text-13 text-muted-foreground'>
      {t('dtvOrder.quotations.spent', { number: first.number ?? '' })}{' '}
      {first.orders.map((order, index) => (
        <span key={order.id ?? index}>
          {index ? ', ' : ''}
          {order.id ? (
            <Link
              to={`/sales/orders/${encodeURIComponent(order.id)}`}
              className='text-primary hover:underline'
            >
              {order.number}
            </Link>
          ) : (
            t('dtvOrder.materials.salesOrder')
          )}
        </span>
      ))}
    </span>
  );
}

interface DraftAnswer {
  readonly values: Readonly<Record<string, unknown>>;
  readonly lines: {
    readonly items?: readonly {
      readonly values: Readonly<Record<string, unknown>>;
      readonly source?: { readonly id: string; readonly lineId: string };
    }[];
  };
}

function Choose({
  offered,
  draft,
  description,
  onChange,
  onClose,
}: Omit<Props, 'orderId'> & {
  readonly offered: readonly OpenQuotation[];
  readonly onClose: () => void;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [busy, setBusy] = useState(false);
  const column = (
    key: string,
    value: (one: OpenQuotation) => string,
    end?: boolean,
  ): TakeColumn<OpenQuotation> => ({
    key,
    title: t(`shortForms.order.choice.${key}`),
    value,
    end,
  });
  const columns = [
    column('number', (one) => one.number ?? ''),
    column('date', (one) => (one.date ? dayText(one.date) : '')),
    column('validTill', (one) => (one.validTill ? dayText(one.validTill) : '')),
    ...(offered.some((one) => one.total !== undefined)
      ? [
          column(
            'total',
            (one: OpenQuotation) =>
              formatAmount(String(one.total ?? ''), i18n.language),
            true,
          ),
        ]
      : []),
  ];

  const take = async (): Promise<void> => {
    setBusy(true);
    const held = (draft.lines.items ?? []).filter((row) => !isBlankLine(row));
    const taken = new Set(held.map((row) => row.values.quotationItem));
    const empty: OpenQuotation[] = [];
    let added: LineDraft[] = [];
    try {
      for (const id of chosen) {
        const { data } = await api.request<{ data: DraftAnswer }>({
          path: 'documents/salesOrder/draft',
          method: 'POST',
          json: { sources: [{ type: 'quotation', id }] },
        });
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
        const lines = made.lines.items ?? [];
        // `draftOf` names its rows by their place, which two quotations share.
        added = [
          ...added,
          ...lines.map((row) => ({ ...row, key: `${id}-${row.key}` })),
        ];
        const one = offered.find((row) => row.id === id);
        if (!lines.length && one) empty.push(one);
      }
      for (const one of empty)
        toaster.show({
          type: 'error',
          title: t(
            one.orders.length
              ? 'dtvOrder.quotations.gone'
              : 'dtvOrder.quotations.nothing',
            {
              number: one.number ?? '',
              orders: one.orders
                .map(
                  (order) => order.number ?? t('dtvOrder.materials.salesOrder'),
                )
                .join(', '),
            },
          ),
        });
      if (added.length)
        onChange({
          ...draft,
          lines: { ...draft.lines, items: [...held, ...added] },
        });
      onClose();
    } catch {
      toaster.show({ type: 'error', title: t('sales.screens.take.failed') });
      setBusy(false);
    }
  };

  return (
    <FormDialog
      open
      onClose={onClose}
      size='lg'
      busy={busy}
      header={
        <OverlayHeader
          lead={<TileLead icon={FileText} tone='blue' />}
          title={t('dtvOrder.quotations.take')}
        />
      }
      footer={
        <OverlayFooter
          note={t('shortForms.order.onlyRemaining')}
          primary={{
            label: t('shortForms.order.takeCount', { count: chosen.length }),
            disabled: !chosen.length || busy,
            busy,
            onClick: () => void take(),
          }}
        />
      }
    >
      <FormSection description={t('shortForms.order.validOfCustomer')}>
        <TakeChoices
          rows={offered}
          columns={columns}
          chosen={chosen}
          onChosen={setChosen}
        />
      </FormSection>
    </FormDialog>
  );
}
