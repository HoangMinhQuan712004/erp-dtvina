import { useApiClient } from '@nocobase/app-client';
import { useEffect, useMemo, useState, type ReactElement } from 'react';

import { LinesEditor } from './lines-editor.js';
import { PERIOD_CLOSED_SPEC } from './line-specs.js';
import type { CatalogLinesProps } from './parts.js';

/**
 * The table "Chứng từ bị đóng" of an accounting period (closed_document.json). The type is a choice among the types a period can close
 * (`accounting/periods/closableTypes`: the types that post, plus the period closing voucher); the server describes it as a string, so
 * the line is described again here as a choice. A type a saved line holds that is no longer on the list stays a choice, so it still reads.
 */
export function PeriodClosedLines(props: CatalogLinesProps): ReactElement {
  const api = useApiClient();
  const [types, setTypes] = useState<readonly string[]>([]);
  useEffect(() => {
    let live = true;
    void api
      .request<{ data: string[] }>({ path: 'accounting/periods/closableTypes' })
      .then(({ data }) => live && setTypes(data))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api]);
  // A line that names a type no longer on the list still reads: its type is kept as a choice.
  const held = props.rows.map((row) => row.values.documentType ?? '');
  const heldKey = held.join('|');
  const line = useMemo(() => {
    const keys = [...new Set([...types, ...held.filter(Boolean)])];
    return {
      ...props.line,
      fields: props.line.fields.map((field) =>
        field.name === 'documentType'
          ? {
              ...field,
              type: 'choice' as const,
              options: keys.map((key) => ({
                value: key,
                title: `accounting.${key}.title`,
              })),
            }
          : field,
      ),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.line, types, heldKey]);
  return (
    <LinesEditor
      {...props}
      line={line}
      spec={PERIOD_CLOSED_SPEC}
      catalog='accountingPeriod'
    />
  );
}
