import type { DocLineColumn } from '#components/document-form';
import type { ViewStep } from '#components/short-form/view';

import { underTest } from '../../../../server/features/project.js';

/**
 * Here goods leave and are owed for on one paper, the Phiếu xuất kho, so the core's two boxes over an order ("Giao hàng",
 * "Hoá đơn") and its two columns ("Đã giao", "Đã lập hoá đơn") say one thing twice (`client/pages/sales/selling/selling-view.tsx`).
 */
export function oneIssueStep(
  steps: readonly ViewStep[],
  label: string,
): readonly ViewStep[] {
  const slip = steps.find((step) => step.key === 'invoice');
  const goods = steps.find((step) => step.key === 'delivery');
  if (!slip) return steps;
  // The core counts the slips on the box of the invoice, and how much has left on that of the goods.
  if (!goods)
    return steps.map((step) => (step === slip ? { ...slip, label } : step));
  return steps.flatMap((step) =>
    step === slip
      ? []
      : step === goods
        ? [{ ...goods, label, link: slip.link ?? goods.link }]
        : [step],
  );
}

/** A service has no figure in the core's column of goods, but it is on the slip all the same: then that of the slip stays. */
export function oneIssueColumn(
  columns: readonly DocLineColumn[],
  services: boolean,
): readonly DocLineColumn[] {
  if (
    !columns.some((column) => column.key === 'delivered') ||
    !columns.some((column) => column.key === 'invoiced')
  )
    return columns;
  const spare = services ? 'delivered' : 'invoiced';
  return columns.filter((column) => column.key !== spare);
}

/** For the core's view of an order; every other paper, and the core's own tests, keep both. */
export const oneIssue = {
  steps: (kind: string, steps: readonly ViewStep[], label: string) =>
    underTest || kind !== 'order' ? steps : oneIssueStep(steps, label),
  columns: (
    kind: string,
    columns: readonly DocLineColumn[],
    services: boolean,
  ) =>
    underTest || kind !== 'order' ? columns : oneIssueColumn(columns, services),
};
