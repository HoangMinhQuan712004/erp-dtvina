import { useApiClient, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ClipboardList } from 'lucide-react';
import { useState, type ReactElement } from 'react';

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
import { plain } from '../../purchasing/model.js';
import {
  REQUEST_KEY,
  requestViewPath,
  type RequestView,
  type ViewLine,
} from '../../purchasing/request/model.js';

interface Waiting {
  readonly id: string;
  readonly number: string | null;
  readonly purpose: string;
  readonly stage: string;
  readonly itemSummary: string | null;
  readonly scheduleDate: string | null;
}

/** The entry line a request line becomes: what is left of it, in its unit, joined to it. */
function entryLine(
  request: string,
  line: ViewLine,
  transfer: boolean,
): LineDraft {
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
      sWarehouse:
        (transfer ? line.fromWarehouse?.id : line.warehouse?.id) ?? '',
      tWarehouse: transfer ? (line.warehouse?.id ?? '') : '',
      materialRequest: request,
      materialRequestItem: line.id,
    },
  };
}

/** The one value the taken lines agree on, else nothing. */
function common(lines: readonly LineDraft[], name: string): string {
  const values = new Set(lines.map((row) => row.values[name] ?? ''));
  const [only] = values;
  return values.size === 1 ? (only ?? '') : '';
}

/**
 * "Lấy từ yêu cầu vật tư" on a new issue or transfer: the confirmed requests of the same purpose still to be served,
 * several at once. A line already taken is not taken twice.
 */
export function TakeRequests({
  purpose,
  draft,
  onChange,
}: {
  readonly purpose: 'materialIssue' | 'materialTransfer';
  readonly draft: CatalogDraft;
  readonly onChange: (draft: CatalogDraft) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const off = useFeatureOff('materialRequests');
  const can = useDocumentCan(REQUEST_KEY, 'view').can;
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<readonly string[]>([]);
  const read = useListData<{ data: { rows: readonly Waiting[] } }>(
    'purchasing/requests?tab=all&pageSize=100',
    { active: !off && can, scopes: [`documents/${REQUEST_KEY}`] },
  );
  const transfer = purpose === 'materialTransfer';
  const found = (read.data?.data.rows ?? []).filter(
    (row) =>
      row.purpose === (transfer ? 'transfer' : 'issue') &&
      (row.stage === 'waiting' || row.stage === 'partly'),
  );
  if (off || !can) return null;
  const words = (key: string, values?: Record<string, unknown>): string =>
    t(`stockShort.take.${key}`, values ?? {});

  const take = async (): Promise<void> => {
    setOpen(false);
    try {
      const views = await Promise.all(
        chosen.map((id) =>
          api
            .request<{ data: RequestView }>({ path: requestViewPath(id) })
            .then(({ data }) => data),
        ),
      );
      const held = (draft.lines.items ?? []).filter((row) => !isBlankLine(row));
      const taken = new Set(held.map((row) => row.values.materialRequestItem));
      const added = views.flatMap((view) =>
        view.lines
          .filter((line) => line.remainingQty > 0 && !taken.has(line.id))
          .map((line) => entryLine(view.id, line, transfer)),
      );
      if (!added.length) {
        toaster.show({ type: 'error', title: words('nothing') });
        return;
      }
      const lines = [...held, ...added];
      const values = { ...draft.values };
      if (!values.fromWarehouse)
        values.fromWarehouse = common(added, 'sWarehouse');
      if (transfer && !values.toWarehouse)
        values.toWarehouse = common(added, 'tWarehouse');
      onChange({ ...draft, values, lines: { ...draft.lines, items: lines } });
    } catch {
      toaster.show({ type: 'error', title: words('failed') });
    }
  };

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
                onClick: () => void take(),
              }}
            />
          }
        >
          <FormSection
            description={found.length ? words('hint') : words('none')}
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
