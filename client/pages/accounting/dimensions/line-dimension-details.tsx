import type { DocDetail } from '#components/document-form';

import { DimensionValueName } from './dimension-value-name.js';
import type { useDimensions } from './use-dimensions.js';

/**
 * The dimensions and the project of one line of a read voucher, as details of the line (`kind: 'info'`) for a table's
 * `renderDetails`: one entry for each that holds a value (a cell left empty means "same as the head" and says nothing).
 */
export function lineDimensionDetails(
  values: Readonly<Record<string, string>>,
  voucherType: string,
  projectName: string | undefined,
  active: ReturnType<typeof useDimensions>['active'],
  t: (key: string) => string,
): DocDetail[] {
  return [
    ...active
      .filter((item) => values[item.fieldname])
      .map((item): DocDetail => ({
        key: item.fieldname,
        label: item.label,
        kind: 'info',
        value: (
          <DimensionValueName
            fieldname={item.fieldname}
            voucherType={voucherType}
            value={values[item.fieldname] ?? ''}
          />
        ),
      })),
    ...(values.project
      ? [
          {
            key: 'project',
            label: t('accounting.dimension.fields.project'),
            kind: 'info' as const,
            value: projectName ?? values.project,
          },
        ]
      : []),
  ];
}
