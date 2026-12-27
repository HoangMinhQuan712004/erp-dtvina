import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState, useRef } from 'react';

import type { CatalogDraft } from '../../catalogs/form-model.js';
import { returnBody, typedRows, type ReturnSource } from './model.js';

/** What the server would save: the money of the return invoice and of each row, positive. */
export interface ReturnFigures {
  readonly total: number;
  readonly net: number;
  readonly tax: number;
  readonly lines: readonly {
    readonly sourceLineId: string | null;
    readonly amount: number;
    readonly taxRate: number;
  }[];
}

const WAIT_MS = 400;

/**
 * The figures of an invoice return as typed, worked out by the server the way saving does (`sales/returns/preview`), so discount,
 * tax and rounding are never guessed here. Nothing while nothing is typed, while the answer is on its way or when it is refused.
 */
export function useReturnFigures(
  source: ReturnSource,
  draft: CatalogDraft,
  active: boolean,
): ReturnFigures | undefined {
  const api = useApiClient();
  const wanted =
    active && source.type === 'salesInvoice' && typedRows(draft).length
      ? JSON.stringify(returnBody(source, draft))
      : '';
  const [read, setRead] = useState<{ of: string; figures?: ReturnFigures }>({
    of: '',
  });
  // The first question of a form goes at once; only what is typed after it waits.
  const asked = useRef(false);
  useEffect(() => {
    if (!wanted) return;
    const timer = setTimeout(
      () => {
        asked.current = true;
        void api
          .request<{ data: Partial<ReturnFigures> }>({
            path: 'sales/returns/preview',
            method: 'POST',
            json: JSON.parse(wanted) as Record<string, unknown>,
          })
          .then(({ data }) =>
            setRead({
              of: wanted,
              figures:
                data.total === undefined ? undefined : (data as ReturnFigures),
            }),
          )
          .catch(() => setRead({ of: wanted }));
      },
      asked.current ? WAIT_MS : 0,
    );
    return () => clearTimeout(timer);
  }, [api, wanted]);
  return read.of === wanted ? read.figures : undefined;
}
