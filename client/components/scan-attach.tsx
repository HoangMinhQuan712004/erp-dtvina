import { useApiClient, useSubmission } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ScanBarcode } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import type { DocumentTypeDescription } from '#components/document-list';
import {
  FormDialog,
  FormSection,
  OverlayFooter,
  OverlayHeader,
  TileLead,
} from '#components/overlay';
import { Input } from '#components/ui/input';
import { useListData } from '#hooks/use-list-data';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#components/ui/select';

import { useFormProblems } from '../pages/catalogs/errors.js';
import { changesOf, draftOf } from '../pages/catalogs/form-model.js';
import { codeProblem, withCode } from '../pages/catalogs/item-barcodes.js';
import { useCatalogRows } from '../pages/stock/catalog-rows.js';

export interface FoundItem {
  readonly id: string;
  readonly name: string;
  readonly code?: string | null;
}

/** Items whose name or code holds what was typed, as the item picker of a voucher finds them. */
export function useItemSearch(
  source: string,
  text: string,
): readonly FoundItem[] {
  const wanted = text.trim();
  const read = useListData<{ data: readonly FoundItem[] }>(
    `${source}?search=${encodeURIComponent(wanted)}`,
    { active: wanted.length >= 2 },
  );
  return wanted.length >= 2 ? (read.data?.data ?? []) : [];
}

/**
 * "Gắn cho một mặt hàng" (mau-quet-ma): the code nothing has is written into the barcodes of an item, through the same save
 * as the item's own form, so the server checks the right, the check digit and that no other item holds it.
 */
export function AttachCode({
  code,
  source,
  onClose,
  onDone,
}: {
  readonly code: string;
  readonly source: string;
  readonly onClose: () => void;
  readonly onDone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const submission = useSubmission();
  const described = useListData<{ data: DocumentTypeDescription }>(
    'documents/item',
  );
  const description = described.data?.data;
  const problems = useFormProblems(description);
  const uoms = useCatalogRows('uom');
  const [text, setText] = useState('');
  const [item, setItem] = useState<FoundItem>();
  const [uom, setUom] = useState('');
  const [failure, setFailure] = useState<string>();
  const [busy, setBusy] = useState(false);
  const found = useItemSearch(source, item ? '' : text);
  const record = useListData<{ data: Record<string, unknown> }>(
    `documents/item/records/${encodeURIComponent(item?.id ?? '')}`,
    { active: Boolean(item) },
  );
  const held = record.data?.data;
  const units = item && held ? unitsOf(held) : [];

  const save = async (): Promise<void> => {
    if (!description || !held || !item || busy) return;
    const base = draftOf(description, held);
    const added = withCode({ uom: uom || units[0] || '' }, code);
    const draft = {
      ...base,
      lines: {
        ...base.lines,
        barcodes: [
          ...(base.lines.barcodes ?? []),
          { key: 'new-barcode', values: added },
        ],
      },
    };
    const wrong = codeProblem(added);
    if (wrong?.kind === 'checkDigit') {
      setFailure(t('shortForms.item.checkDigit', { digit: wrong.expected }));
      return;
    }
    const body = changesOf(description, base, draft);
    if (!body) return;
    const path = `documents/item/records/${encodeURIComponent(item.id)}`;
    setBusy(true);
    setFailure(undefined);
    try {
      await submission.run({ path, body }, (key, signal) =>
        api
          .request({
            path,
            method: 'PATCH',
            json: body,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
    } catch (error) {
      settleSubmission(submission, error);
      const fields = problems.server(error, draft);
      setFailure(Object.values(fields)[0] ?? t('stockShort.scan.attachFailed'));
      setBusy(false);
      return;
    }
    setBusy(false);
    announceDataChange({ scopes: ['documents/item'] });
    onDone();
  };

  return (
    <FormDialog
      open
      onClose={onClose}
      size='sm'
      header={
        <OverlayHeader
          lead={<TileLead icon={ScanBarcode} tone='orange' />}
          eyebrow={code}
          title={t('stockShort.scan.attach')}
        />
      }
      footer={
        <OverlayFooter
          primary={{
            label: t('stockShort.scan.attachSave'),
            disabled: !item || !held || busy,
            onClick: () => void save(),
          }}
        />
      }
    >
      <FormSection>
        <div className='grid gap-3 text-sm'>
          <Input
            className='h-11 text-base'
            value={item ? item.name : text}
            placeholder={t('stockShort.scan.findItem')}
            aria-label={t('stockShort.scan.findItem')}
            onChange={(event) => {
              setItem(undefined);
              setUom('');
              setFailure(undefined);
              setText(event.target.value);
            }}
          />
          {!item && found.length ? (
            <ul className='max-h-64 divide-y overflow-y-auto rounded-lg border'>
              {found.map((one) => (
                <li key={one.id}>
                  <button
                    type='button'
                    className='flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left hover:bg-muted'
                    onClick={() => setItem(one)}
                  >
                    <span className='font-medium'>{one.name}</span>
                    <span className='text-muted-foreground'>{one.code}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {units.length > 1 ? (
            <Select
              items={units.map((one) => ({
                value: one,
                label: uoms.name(one),
              }))}
              value={uom || units[0]}
              onValueChange={(value) => setUom(String(value))}
            >
              <SelectTrigger
                aria-label={t('catalogs.fields.uom')}
                className='w-full text-base data-[size=default]:h-11'
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className='w-max min-w-(--anchor-width)'>
                {units.map((one) => (
                  <SelectItem
                    key={one}
                    value={one}
                    className='pointer-coarse:min-h-11'
                  >
                    {uoms.name(one)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          {failure ? (
            <p role='alert' className='text-destructive'>
              {failure}
            </p>
          ) : null}
        </div>
      </FormSection>
    </FormDialog>
  );
}

const idOf = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof (value as { id?: unknown } | null)?.id === 'string'
      ? (value as { id: string }).id
      : '';

/** The stock unit first, then the units of the item's conversion table. */
// eslint-disable-next-line react-refresh/only-export-components -- the scan screen offers the same units
export function unitsOf(record: Record<string, unknown>): string[] {
  const lines = (record.lines ?? {}) as {
    uoms?: readonly Record<string, unknown>[];
  };
  const rows = (lines.uoms ?? []).map((row) =>
    idOf((row.values as Record<string, unknown> | undefined)?.uom ?? row.uom),
  );
  return [...new Set([idOf(record.uom), ...rows])].filter(Boolean);
}
