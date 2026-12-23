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
}: {
  readonly draft: CatalogDraft;
  readonly onChange: (draft: CatalogDraft) => void;
  /** A request to take at once, without the dialog: the work "Đặt mua" opens the order with it. */
  readonly auto?: string;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const off = useFeatureOff('materialRequests');
  const can = useDocumentCan(REQUEST_KEY, 'view').can;
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<readonly string[]>([]);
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
      const added = views.flatMap((view) =>
        view.lines
          .filter(
            (line) =>
              line.remainingQty > 0 &&
              !taken.has(line.id) &&
              (!supplier || !line.supplier || line.supplier.id === supplier),
          )
          .map((line) => orderLine(view.id, line)),
      );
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
        <ClipboardList aria-hidden />
        {words('button')}
      </Button>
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
