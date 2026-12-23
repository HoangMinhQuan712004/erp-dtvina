import type { ReactElement } from 'react';

import { useFeatureOff } from '#lib/features';

import type { CatalogLinesProps } from '../catalogs/parts.js';
import { OperationEditor } from './flow/editor.js';
import { OperationLines } from './operation-lines.js';

/** The operations of a routing: the table a BOM's operations are (`OperationLines`), over the rows of the catalog record's draft. */
export function RoutingLines({
  line,
  rows,
  onChange,
  problems,
  refs,
}: CatalogLinesProps): ReactElement {
  const noAccounting = useFeatureOff('accounting');
  // With the full entry off, a routing is drawn as the diagram it is: branches can be made and seen.
  const short = useFeatureOff('fullEntry');
  if (short)
    return (
      <OperationEditor
        docType='routing'
        lineFields={line.fields}
        rows={rows}
        onChange={onChange}
        problems={problems}
        refs={refs}
        idPrefix='routing'
      />
    );
  return (
    <OperationLines
      docType='routing'
      lineFields={line.fields}
      rows={rows}
      onChange={onChange}
      problems={problems}
      refs={refs}
      idPrefix='routing'
      tableId='documents.routing.operations'
      noAccounting={noAccounting}
    />
  );
}
