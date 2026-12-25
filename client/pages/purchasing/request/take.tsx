import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardList } from 'lucide-react';
import { useEffect, useState, type ReactElement } from 'react';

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
import { useFeatureOff } from '#lib/features';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import {
  isBlankLine,
  type CatalogDraft,
  type LineDraft,
} from '../../catalogs/form-model.js';
import { plain } from '../model.js';
import {
  REQUEST_KEY,
  requestViewPath,
  type RequestView,
  type ViewLine,
} from './model.js';

interface Waiting {
  readonly id: string;
  readonly number: string | null;
  readonly purpose: string;
  readonly itemSummary: string | null;
  readonly scheduleDate: string | null;
}

/** The order line a request line becomes: what is left of it, in its unit, joined to it. */
function orderLine(request: string, line: ViewLine): LineDraft {
  return {
    key: `src-${line.id}`,
    values: {
      itemCode: line.item.id,
      itemName: line.itemName ?? line.item.name,
      description: line.description ?? '',
      qty: plain(line.remainingQty),
      uom: line.uom?.id ?? '',
      stockUom: line.stockUom?.id ?? '',
      conversionFactor: plain(line.conversionFactor),
      warehouse: line.warehouse?.id ?? '',
      scheduleDate: line.scheduleDate ?? '',
      materialRequest: request,
      materialRequestItem: line.id,
    },
  };
}

/**
 * "Lấy từ yêu cầu vật tư" on a new or a saved draft purchase order, as "Lấy từ phiếu nhận" of an invoice: the requests still to order,
 * several at once. With a supplier on the order, lines meant for another supplier are left to their own order.
 */
export function TakeRequests({
  draft,
  onChange,
  auto = '',
  onSupplier,
}: {
  readonly draft: CatalogDraft;
  readonly onChange: (draft: CatalogDraft) => void;
  /** A request to take at once, without the dialog: the work "Đặt mua" opens the order with it. */
  readonly auto?: string;
  /** Chooses the order's supplier as a pick by hand does, with its currency, price list and terms. */
  readonly onSupplier?: (id: string) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const off = useFeatureOff('materialRequests');
  const can = useDocumentCan(REQUEST_KEY, 'view').can;
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const [pending, setPending] = useState('');
  const [suggested, setSuggested] = useState<readonly string[]>([]);
  const read = useListData<{ data: { rows: readonly Waiting[] } }>(
    'purchasing/requests?tab=toOrder&pageSize=100',
    { active: !off && can, scopes: [`documents/${REQUEST_KEY}`] },
  );
  const found = (read.data?.data.rows ?? []).filter(
    (row) => row.purpose === 'purchase',
  );
  const words = (key: string, values?: Record<string, unknown>): string =>
    t(`purchasingScreens.request.take.${key}`, values ?? {});

  const take = async (ids: readonly string[]): Promise<void> => {
    setOpen(false);
    try {
      const views = await Promise.all(
        ids.map((id) =>
          api
            .request<{ data: RequestView }>({ path: requestViewPath(id) })
            .then(({ data }) => data),
        ),
      );
      const supplier = draft.values.supplier ?? '';
      const taken = new Set(
        (draft.lines.items ?? []).map((row) => row.values.materialRequestItem),
      );
      const wanted = views.flatMap((view) =>
        view.lines
          .filter(
            (line) =>
              line.remainingQty > 0 &&
              !taken.has(line.id) &&
              (!supplier || !line.supplier || line.supplier.id === supplier),
          )
          .map((line) => ({ view, line })),
      );
      const added = wanted.map(({ view, line }) => orderLine(view.id, line));
      if (!added.length) {
        // The server counts what drafts hold as taken: a request can be listed with nothing left to add.
        const left = views.some((view) =>
          view.lines.some((line) => line.remainingQty > 0),
        );
        toaster.show({
          type: 'error',
          title: words(left ? 'nothing' : 'allTaken'),
        });
        return;
      }
      // The order's "Kho nhận" is filled when the requests agree on one, as the order made from a request carries it.
      const places = new Set(views.map((view) => view.setWarehouse?.id ?? ''));
      const [place] = places;
      // The order's "Ngày cần hàng" is the earliest day a taken line is needed, unless one was typed.
      const [soonest] = added
        .flatMap((line) => line.values.scheduleDate || [])
        .sort();
      // The supplier the requests name: filled when every line taken names the same one, only said when they differ.
      const named = new Set(wanted.map(({ line }) => line.supplier?.id ?? ''));
      const [only] = named;
      if (!supplier && named.size === 1 && only) setPending(only);
      setSuggested([
        ...new Set(wanted.flatMap(({ line }) => line.supplier?.name ?? [])),
      ]);
      onChange({
        ...draft,
        values: {
          ...draft.values,
          ...(!draft.values.setWarehouse && places.size === 1 && place
            ? { setWarehouse: place }
            : {}),
          ...(!draft.values.scheduleDate && soonest
            ? { scheduleDate: soonest }
            : {}),
        },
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

  // Chosen once the form holds the new lines, so the supplier's own fields are filled over them.
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => {
      setPending('');
      onSupplier?.(pending);
    }, 0);
    return () => clearTimeout(timer);
  });

  const [autoTaken, setAutoTaken] = useState(false);
  useEffect(() => {
    if (!auto || autoTaken) return;
    // Deferred: the form takes its blank values first, and an effect may not set state at once.
    const timer = setTimeout(() => {
      setAutoTaken(true);
      void take([auto]);
    }, 0);
    return () => clearTimeout(timer);
  });
  if (off || !can || !found.length) return null;
  return (
    <div className='flex flex-col items-end'>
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
        <ClipboardList aria-hidden />
        {words('button')}
      </Button>
      {!draft.values.supplier && suggested.length > 1 ? (
        <p className='mt-1 text-13 text-muted-foreground'>
          {words('suggested', { names: suggested.join(', ') })}
        </p>
      ) : null}
      {open ? (
        <FormDialog
          open
          onClose={() => setOpen(false)}
          size='sm'
          header={
            <OverlayHeader
              lead={<TileLead icon={ClipboardList} tone='orange' />}
              eyebrow={words('eyebrow')}
              title={words('button')}
            />
          }
          footer={
            <OverlayFooter
              primary={{
                label: words('add'),
                disabled: !chosen.length,
                onClick: () => void take(chosen),
              }}
            />
          }
        >
          <FormSection
            description={words(draft.values.supplier ? 'hintSupplier' : 'hint')}
          >
            <ul className='divide-y'>
              {found.map((request) => (
                <li key={request.id}>
                  <label className='flex min-h-11 items-center gap-3 py-2 text-sm'>
                    <input
                      type='checkbox'
                      className='size-4 accent-primary'
                      checked={chosen.includes(request.id)}
                      onChange={(event) =>
                        setChosen(
                          event.target.checked
                            ? [...chosen, request.id]
                            : chosen.filter((id) => id !== request.id),
                        )
                      }
                    />
                    <span className='min-w-0 flex-1'>
                      <span className='block font-medium tabular-nums'>
                        {request.number}
                      </span>
                      <span className='block truncate text-13 text-muted-foreground'>
                        {request.itemSummary}
                      </span>
                    </span>
                    <span className='text-13 whitespace-nowrap text-muted-foreground tabular-nums'>
                      {words('needed', {
                        date: dayText(request.scheduleDate ?? ''),
                      })}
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
