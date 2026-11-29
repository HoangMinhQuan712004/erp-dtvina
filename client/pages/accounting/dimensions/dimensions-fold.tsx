import { useTranslation } from '@nocobase/i18n/client';
import type { ReactElement, ReactNode } from 'react';

import { DocFold, DocGrid } from '#components/document-form';

import { useDimensions, type DimensionDefinition } from './use-dimensions.js';

/**
 * The "Chiều kế toán" fold at the head of a voucher: the dimensions in use, each by its own name, and the project (ERPNext's
 * "Accounting Dimensions" section holds `cost_center`, the dimensions and `project`; here the cost centre keeps its place in
 * the accounting fold, and the project is the last cell). Shown only when something is in it: a dimension in use, or a project cell
 * the voucher has. Closed while it is empty, open when it holds a value or one of its cells has an error.
 */
export function DimensionsFold({
  dimensions,
  hasProject,
  values,
  cell,
  failed,
  view = false,
  children,
}: {
  /** The dimensions in use (`useDimensions().active`). */
  readonly dimensions: readonly DimensionDefinition[];
  /** Whether the voucher has a `project` cell (every voucher here does; a screen without one leaves the fold to the dimensions). */
  readonly hasProject: boolean;
  readonly values: Readonly<Record<string, string>>;
  /** One cell of the voucher's grid by field name; `label` names it when it is not the field's title. */
  readonly cell: (
    name: string,
    options: { readonly span?: 1 | 2 | 4; readonly label?: string },
  ) => ReactNode;
  /** Whether a cell of the fold has a server or check error: opens the fold. */
  readonly failed: (names: readonly string[]) => boolean;
  readonly view?: boolean;
  /** More cells of the voucher that belong here (a payment's cost centre). */
  readonly children?: ReactNode;
}): ReactElement | null {
  const { t } = useTranslation();
  const { enabled } = useDimensions();
  // The project cell follows the company's setting "enable accounting dimensions" like the dimensions beside it (ERPNext shows the
  // section's cells only when the feature is on); a voucher that already holds a project keeps showing it, so the value is never hidden.
  const showProject = hasProject && (enabled || Boolean(values.project));
  if (!dimensions.length && !showProject) return null;
  const names = [
    ...dimensions.map((item) => `dimension${item.slot}`),
    ...(showProject ? ['project'] : []),
  ];
  const filled = names.filter((name) => values[name]);
  const summary = filled.length
    ? [
        ...dimensions
          .filter((item) => values[`dimension${item.slot}`])
          .map((item) => item.label),
        ...(showProject && values.project ? [t('accounting.dimension.fields.project')] : []),
      ].join(', ')
    : t('accounting.dimension.fold.none');
  return (
    <DocFold
      key='dimensions'
      view={view}
      empty={!filled.length}
      title={t('accounting.dimension.fold.title')}
      summary={summary}
      defaultOpen={filled.length > 0}
      forceOpen={failed(names)}
    >
      <DocGrid>
        {dimensions.map((item) =>
          cell(`dimension${item.slot}`, { span: 2, label: item.label }),
        )}
        {showProject ? cell('project', { span: 2 }) : null}
        {children}
      </DocGrid>
    </DocFold>
  );
}
