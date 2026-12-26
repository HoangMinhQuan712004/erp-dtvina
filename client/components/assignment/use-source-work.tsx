import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';

/** The key of a form opened from a document (`?source=…`, `?order=…`); empty when it names none. */
export function sourceKeyOf(params: URLSearchParams): string {
  return ['source', 'order', 'receipt', 'invoice']
    .flatMap((name) =>
      params.get(name) ? [`${name}=${params.get(name)}`] : [],
    )
    .join('&');
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

/** The documents the address names, for a form that sends no `sources` of its own. */
export function sourcesIn(
  params: URLSearchParams,
  side: 'sales' | 'purchase',
): { type: string; id: string }[] {
  const [type, id] = (params.get('source') ?? '').split(':');
  const order = params.get('order');
  const receipt = params.get('receipt');
  return [
    ...(type && id ? [{ type, id }] : []),
    ...(order ? [{ type: `${side}Order`, id: order }] : []),
    ...(receipt ? [{ type: 'purchaseReceipt', id: receipt }] : []),
  ];
}

interface Holder {
  readonly holder?: string;
  /** The holder's own draft already holds the goods: its note says it. */
  readonly drafted?: boolean;
  readonly reassign?: { readonly itemId: string; readonly unitId: string };
}

/**
 * A new document made from a source whose work is someone else's (#309): what the form says as it opens, while it is
 * locked. `body` is what the form would send; it is asked again when the documents it names change (a form that reads
 * its source's rows after opening).
 */
export function useSourceWork(
  typeKey: string,
  from: string,
  body: Record<string, unknown> | undefined,
): { readonly shut: boolean; readonly notice: ReactNode } {
  const { t } = useTranslation();
  const api = useApiClient();
  const [found, setFound] = useState<{
    from: string;
    key: string;
    work: Holder | null;
  }>();
  const asked = body ? JSON.stringify(body) : undefined;
  const key = `${from}|${[...new Set(asked?.match(UUID))].sort().join()}`;
  const done = found?.key === key;
  useEffect(() => {
    if (!asked || done) return;
    const stop = new AbortController();
    api
      .request<{ data: Holder | null }>({
        path: `documents/${typeKey}/workHolder`,
        method: 'POST',
        json: JSON.parse(asked) as Record<string, unknown>,
        signal: stop.signal,
      })
      // A refusal here is said again by "Xác nhận": the form stays as it is.
      .then(({ data }) => setFound({ from, key, work: data }))
      .catch(() => undefined);
    return () => stop.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps, @eslint-react/exhaustive-deps -- asked again by the documents named, not by every value
  }, [api, done, key, typeKey, Boolean(asked)]);
  const work = found?.from === from ? found.work : null;
  if (!work) return { shut: false, notice: undefined };
  if (work.drafted) return { shut: true, notice: undefined };
  const notice = (
    <span className='flex flex-wrap items-center gap-x-2'>
      <span>
        {t(
          work.holder
            ? 'manufacturingScreens.paper.heldBy'
            : 'manufacturingScreens.paper.notHandedOut',
          { name: work.holder },
        )}
      </span>
      {work.reassign ? (
        <Link
          className='inline-flex font-semibold underline underline-offset-4 pointer-coarse:-my-2.5 pointer-coarse:min-h-11 pointer-coarse:items-center'
          to={`/work?${new URLSearchParams({ tab: `unit:${work.reassign.unitId}`, workItem: work.reassign.itemId })}`}
        >
          {t('manufacturingScreens.paper.reassign')}
        </Link>
      ) : null}
    </span>
  );
  return { shut: true, notice };
}
