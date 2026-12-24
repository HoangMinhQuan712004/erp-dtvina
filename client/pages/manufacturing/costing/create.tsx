import { useTranslation } from '@nocobase/i18n/client';
import { Calculator } from 'lucide-react';
import { useState, type ReactElement } from 'react';

import type { DocumentTypeDescription } from '#components/document-list';
import {
  DocBar,
  DocErrorStrip,
  DocField,
  DocumentFrame,
  focusDocField,
  type DocError,
} from '#components/document-form';
import { useListData } from '#hooks/use-list-data';
import { useVisibleDescription } from '#lib/visible-type';

import { BAND_FRAME, BAND_ROW } from '../../accounting/band-grid.js';
import { DocControl } from '../../accounting/payments/doc-control.js';
import { fieldId } from '../../catalogs/noun.js';
import { PurchaseCreateDrawer } from '../../purchasing/create-drawer.js';
import { COSTING_KEY, COSTING_PATH } from './model.js';

/** "Lập giá thành kỳ": the period (and the place of production, when the costing is for one) and a note; the lines come from "Chạy giá thành". */
export function CostingCreatePage(): ReactElement {
  const { t } = useTranslation();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${COSTING_KEY}`,
  );
  const description = useVisibleDescription(COSTING_KEY, described.data?.data);
  // oxlint-disable-next-line react/hook-use-state -- Keep the initial value for this mount.
  const [first] = useState(() => new Date());
  const from = new Date(first.getFullYear(), first.getMonth(), 1);
  const to = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  const day = (date: Date): string =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  return (
    <PurchaseCreateDrawer
      typeKey={COSTING_KEY}
      listPath={COSTING_PATH}
      icon={Calculator}
      tone='amber'
      eyebrow={t('manufacturingScreens.costing.kind')}
      title={t('manufacturingScreens.costing.new')}
      description={description}
      initial={{ periodFrom: day(from), periodTo: day(to) }}
    >
      {(form) => {
        const byName = new Map(
          (description?.fields ?? []).map((field) => [field.name, field]),
        );
        const errors: DocError[] = Object.entries(form.problems).map(
          ([path, message]) => ({
            field: path,
            label: `${byName.has(path) ? t(byName.get(path)!.title) : path}: ${message}`,
          }),
        );
        const cell = (name: string, required = false): ReactElement | null => {
          const field = byName.get(name);
          if (!field) return null;
          const id = fieldId('costing-new', name);
          return (
            <DocField
              key={name}
              name={name}
              label={t(field.title)}
              required={required}
              error={form.problems[name]}
              htmlFor={id}
            >
              <DocControl
                docType={COSTING_KEY}
                field={field}
                id={id}
                label={t(field.title)}
                value={form.draft.values[name] ?? ''}
                onChange={(next) =>
                  form.onChange({
                    ...form.draft,
                    values: { ...form.draft.values, [name]: next },
                  })
                }
                head={form.draft.values}
                invalid={Boolean(form.problems[name])}
                clearable={name === 'costCenterId' || name === 'remarks'}
                clamp={1}
                className='w-full min-w-0'
              />
            </DocField>
          );
        };
        return (
          <DocumentFrame
            strip={<DocErrorStrip errors={errors} />}
            top={
              <div data-slot='costing-fields' className={BAND_FRAME}>
                <div
                  className={`${BAND_ROW} @max-[48rem]/band:grid @max-[48rem]/band:grid-cols-2 @max-[30rem]/band:grid-cols-1`}
                >
                  {cell('periodFrom', true)}
                  {cell('periodTo', true)}
                  {cell('costCenterId')}
                  {cell('remarks')}
                </div>
              </div>
            }
            placement='page'
            bar={
              <DocBar
                edited={form.bar.edited}
                errors={errors.length}
                onNextError={() => {
                  const firstError = errors[0];
                  if (firstError) focusDocField(firstError.field);
                }}
                onDiscard={form.bar.onDiscard}
                busy={form.bar.busy}
                summary={t('manufacturingScreens.costing.draftNote')}
                primary={{
                  label: t('manufacturingScreens.paper.saveDraft'),
                  shortcut: 'Ctrl S',
                  onSelect: form.bar.onSave,
                }}
              />
            }
          />
        );
      }}
    </PurchaseCreateDrawer>
  );
}
