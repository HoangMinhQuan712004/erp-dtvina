import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState, type ReactElement } from 'react';

import type { CatalogOption } from './catalog-picker.js';
import { ReadOnlyValue } from './settings-form/index.js';

/**
 * A linked record as plain text ("156 Hàng hoá"), for whoever may read a settings form and not change it: the same look as every other
 * value there, instead of a picker that cannot be opened. `source` is the picker's own.
 */
export function PickedValue({
  source,
  value,
  empty,
}: {
  readonly source: string;
  /** The record's id; empty when nothing is chosen. */
  readonly value: string;
  readonly empty: string;
}): ReactElement {
  const api = useApiClient();
  const [known, setKnown] = useState<CatalogOption>();
  useEffect(() => {
    if (!value) return undefined;
    const controller = new AbortController();
    void api
      .request<{ data: CatalogOption[] }>({
        path: source,
        query: { ids: value },
        signal: controller.signal,
      })
      .then(
        ({ data }) => setKnown(data.find((item) => item.id === value)),
        () => undefined,
      );
    return () => controller.abort();
  }, [api, source, value]);
  const option = value && known?.id === value ? known : undefined;
  if (!value) return <ReadOnlyValue empty={empty} />;
  return (
    <ReadOnlyValue>
      {option
        ? option.number
          ? `${option.number} ${option.name}`
          : option.name
        : undefined}
    </ReadOnlyValue>
  );
}
