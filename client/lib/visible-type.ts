/**
 * Application change (.agents/rules/features.md, "Phần client"): a type without the fields `GET /api/features` hides.
 * The form, the table and the body to save are all built from the description, so a field taken out here is neither
 * shown nor sent (the server answers 400 to one that is sent).
 */
import { useMemo } from 'react';

import type { DocumentTypeDescription } from '#components/document-list';

import { useFeatureOff, useHiddenFields, type HiddenOf } from './features.js';

/** The vouchers whose "Ngày hạch toán" reads "Ngày phiếu" while Kế toán is off (tat-phan-he-kiem-ke 2.7). */
const DATED: ReadonlySet<string> = new Set([
  'stockEntry',
  'stockReconciliation',
]);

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
  const plainDate = noAccounting && type !== undefined && DATED.has(type);
  return useMemo(() => {
    if (!description) return description;
    const visible = visibleDescription(description, hidden);
    return (
      plainDate
        ? {
            ...visible,
            fields: visible.fields.map((field) =>
              field.name === 'postingDate'
                ? { ...field, title: 'stockScreens.documentDate' }
                : field,
            ),
          }
        : visible
    ) as T;
  }, [description, hidden, plainDate]);
}
