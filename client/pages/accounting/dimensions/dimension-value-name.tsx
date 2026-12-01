import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState, type ReactElement } from 'react';

const known = new Map<string, string>();

/** A saved dimension value as its record's name: one request per distinct value for the page; the id until it arrives. */
export function DimensionValueName({
  fieldname,
  voucherType,
  value,
}: {
  readonly fieldname: string;
  readonly voucherType: string;
  readonly value: string;
}): ReactElement | null {
  const api = useApiClient();
  const key = `${fieldname}:${value}`;
  const [name, setName] = useState<string | undefined>(known.get(key));
  useEffect(() => {
    let live = true;
    if (!value || known.has(key)) return undefined;
    void api
      .request<{ data: { id: string; name: string }[] }>({
        path: `accounting/dimensions/${fieldname}/options`,
        query: { forType: voucherType, ids: value },
      })
      .then(({ data }) => {
        const found = data.find((item) => item.id === value)?.name ?? value;
        known.set(key, found);
        if (live) setName(found);
      })
      .catch(() => live && setName(value));
    return () => {
      live = false;
    };
  }, [api, key, fieldname, value, voucherType]);
  return value ? <span>{name ?? value}</span> : null;
}
