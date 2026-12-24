import { useApiClient, useSubmission, useToaster } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useMemo, useState, type ReactNode } from 'react';

import type {
  CatalogRefs,
  DocumentTypeDescription,
} from '#components/document-list';
import { announceDataChange } from '#hooks/use-data-changes';
import { settleSubmission } from '#hooks/use-submissions';

import { refusalData } from '#lib/refusal-metadata';
import { DocControl } from '../../accounting/payments/doc-control.js';
import { fieldId } from '../../catalogs/noun.js';
import {
  REQUEST_KEY,
  requestViewPath,
  type RequestView,
  type ViewLine,
} from './model.js';

const EPSILON = 1e-9;

/** The supplier of a line still to order: chosen in place by whoever may make the order, read otherwise. */
export function useSupplierCell(
  view: RequestView,
  description: DocumentTypeDescription,
  canSupply: boolean,
): (row: ViewLine) => ReactNode {
  const { t } = useTranslation();
  const api = useApiClient();
  const toaster = useToaster();
  const submission = useSubmission();
  const [saving, setSaving] = useState(false);
  const open = view.status === 'approved' || view.status === 'active';
  const supplierField = description.lines
    .find((line) => line.key === 'items')
    ?.fields.find((field) => field.name === 'supplier');
  const refs = useMemo(
    (): CatalogRefs => ({
      supplier: Object.fromEntries(
        view.lines.flatMap((line) =>
          line.supplier
            ? [
                [
                  line.supplier.id,
                  { code: '', name: line.supplier.name, active: true },
                ],
              ]
            : [],
        ),
      ),
    }),
    [view.lines],
  );

  const supply = async (lineId: string, supplier: string): Promise<void> => {
    if (saving) return;
    setSaving(true);
    const path = `${requestViewPath(view.id)}/suppliers`;
    const json = { lines: [{ lineId, supplier: supplier || null }] };
    try {
      await submission.run({ path, body: json }, (key, signal) =>
        api
          .request({
            path,
            method: 'POST',
            json,
            headers: { 'Idempotency-Key': key },
            signal,
          })
          .then(() => true),
      );
      announceDataChange({ scopes: [`documents/${REQUEST_KEY}`] });
    } catch (error) {
      settleSubmission(submission, error);
      const reason = (error as { reason?: string }).reason ?? '';
      toaster.show({
        type: 'error',
        title: t(`docs.errors.${reason}`, { ...refusalData(error),
          defaultValue: t('purchasingScreens.request.saveFailed'),
        }),
      });
    } finally {
      setSaving(false);
    }
  };

  const supplierCell = (row: ViewLine): ReactNode => {
    if (!(row.remainingQty > EPSILON)) return null;
    if (!canSupply || !open || !supplierField)
      return <span className='break-words'>{row.supplier?.name ?? ''}</span>;
    return (
      <DocControl
        docType={REQUEST_KEY}
        field={supplierField}
        line='items'
        id={fieldId('request-supplier', row.id)}
        label={t('purchasingScreens.request.supplier')}
        value={row.supplier?.id ?? ''}
        onChange={(next) => void supply(row.id, next)}
        head={{}}
        refs={refs}
        clearable={false}
        // Chosen, it reads as text and shows the name whole; empty, it keeps the frame that says "choose".
        bare={Boolean(row.supplier)}
        placeholder={t('purchasingScreens.request.chooseSupplier')}
        className='w-full min-w-0 text-left'
      />
    );
  };

  return supplierCell;
}
