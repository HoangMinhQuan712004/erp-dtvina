/**
 * Application change (.agents/rules/features.md, "Phần client"): a type without the fields `GET /api/features` hides.
 * The form, the table and the body to save are all built from the description, so a field taken out here is neither
 * shown nor sent (the server answers 400 to one that is sent).
 */
import { useMemo } from 'react';

import type { DocumentTypeDescription } from '#components/document-list';

import { useFeatureOff, useHiddenFields, type HiddenOf } from './features.js';

/**
 * The types whose "Ngày hạch toán" reads in plain words while Kế toán is off (tat-phan-he-kiem-ke 2.7), and the title each
 * takes: nothing is posted to books then. The description is the one place every list filter, column, chip and form reads
 * the name from, so the filter menu and the column agree (qt-mold re-check, item 2).
 */
const PLAIN_DATE: Readonly<Record<string, string>> = {
  stockEntry: 'stockScreens.documentDate',
  stockReconciliation: 'stockScreens.documentDate',
  salesInvoice: 'accountingInvoice.columns.postingDatePlain',
  purchaseInvoice: 'accountingInvoice.columns.postingDatePlain',
  paymentEntry: 'stockScreens.documentDate',
};

/**
 * A project of short forms says where a group sits and whether it holds others in plain words (mau-nhom). The
 * description is the one place the tree, the table, the filters and the forms read the names from.
 */
const GROUP_WORDS: Readonly<Record<string, Readonly<Record<string, string>>>> =
  Object.fromEntries(
    (
      [
        ['itemGroup', 'parentItemGroup'],
        ['customerGroup', 'parentCustomerGroup'],
        ['supplierGroup', 'parentSupplierGroup'],
      ] as const
    ).map(([type, parent]) => [
      type,
      { [parent]: 'groupForm.parent', isGroup: 'groupForm.isGroup' },
    ]),
  );

export function visibleDescription(
  description: DocumentTypeDescription,
  hidden: HiddenOf,
): DocumentTypeDescription {
  const fields = description.fields.filter(
    (field) => !hidden.field(field.name),
  );
  const lines = description.lines.flatMap((line) => {
    if (hidden.table(line.key)) return [];
    const kept = line.fields.filter(
      (field) => !hidden.line(line.key, field.name),
    );
    return [
      kept.length === line.fields.length ? line : { ...line, fields: kept },
    ];
  });
  const changed =
    fields.length !== description.fields.length ||
    lines.length !== description.lines.length ||
    lines.some((line, index) => line !== description.lines[index]);
  return changed ? { ...description, fields, lines } : description;
}

export function useVisibleDescription<
  T extends DocumentTypeDescription | undefined,
>(type: string | undefined, description: T): T {
  const hidden = useHiddenFields(type);
  const noAccounting = useFeatureOff('accounting');
  const plainDate =
    noAccounting && type !== undefined ? PLAIN_DATE[type] : undefined;
  const shortEntry = useFeatureOff('fullEntry');
  const groupWords =
    shortEntry && type !== undefined ? GROUP_WORDS[type] : undefined;
  return useMemo(() => {
    if (!description) return description;
    const visible = visibleDescription(description, hidden);
    if (!plainDate && !groupWords) return visible as T;
    return {
      ...visible,
      fields: visible.fields.map((field) => {
        const title =
          field.name === 'postingDate' && plainDate
            ? plainDate
            : groupWords?.[field.name];
        return title ? { ...field, title } : field;
      }),
    } as unknown as T;
  }, [description, hidden, plainDate, groupWords]);
}
