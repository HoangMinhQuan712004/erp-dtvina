import type { DocLineColumn } from '#components/document-form';
import { SHORT_WIDTH } from '#components/short-form';

/** The columns of the goods, written or read; none with money for who may not see the price. */
export function contractColumns(
  t: (key: string) => string,
  priced: boolean,
): DocLineColumn[] {
  const column = (
    key: string,
    role: DocLineColumn['role'],
    width?: string,
  ): DocLineColumn => ({
    key,
    header: t(`dtvContract.columns.${key}`),
    role,
    width,
  });
  return [
    column('itemId', 'name'),
    column('qty', 'quantity', SHORT_WIDTH.qty),
    column('uom', 'text', SHORT_WIDTH.uom),
    ...(priced
      ? [
          column('rate', 'rate', SHORT_WIDTH.rate),
          column('vatPercent', 'quantity', SHORT_WIDTH.discount),
          column('amount', 'amount', SHORT_WIDTH.amount),
        ]
      : []),
  ];
}
