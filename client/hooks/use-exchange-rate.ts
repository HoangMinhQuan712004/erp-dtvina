import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState } from 'react';

import { dayText } from '#lib/day-text';

/**
 * The rate of `from` to the company's currency on a day (`GET /api/accounting/exchangeRate`, ERPNext's `get_exchange_rate`): 0 when
 * the books have none for the day (the server answers 0, and a failed read counts as none), so the cell stays empty and says so.
 * `side` narrows to a rate entered for buying or for selling; `forType` is the document type being made (its view right).
 */
export async function fetchRate(
  api: ReturnType<typeof useApiClient>,
  options: {
    readonly from: string;
    readonly to: string;
    readonly date: string;
    readonly forType: string;
    readonly side?: 'forBuying' | 'forSelling';
  },
): Promise<number> {
  try {
    const answer = await api.request<{ data: { rate: number | string } }>({
      path: 'accounting/exchangeRate',
      query: {
        from: options.from,
        to: options.to,
        date: options.date,
        forType: options.forType,
        ...(options.side ? { side: options.side } : {}),
      },
    });
    return Number(answer.data.rate) || 0;
  } catch {
    return 0;
  }
}

/**
 * "Tỷ giá ngày …" beside a form's rate cell, when the rate in the cell is that of another day than the voucher's: the books
 * had none for the day, so an earlier one was taken. Nothing for the company's currency (`from` empty), for a rate the
 * person typed, or when the server does not say the day.
 */
export function useRateDateNote({
  from,
  to,
  date,
  value,
  forType,
  side,
  buying = false,
  selling = false,
}: {
  readonly from: string | undefined;
  readonly to: string;
  readonly date: string | undefined;
  readonly value: string | undefined;
  readonly forType: string;
  readonly side?: 'forBuying' | 'forSelling';
  /** Ask Mua hàng's route (buying side, no document type): a purchase form closed to the accounting one. */
  readonly buying?: boolean;
  /** The same for Bán hàng (selling side): a sales form closed to the accounting route. */
  readonly selling?: boolean;
}): string | undefined {
  const api = useApiClient();
  const { t } = useTranslation();
  const key =
    from && from !== to && date
      ? `${from}:${to}:${date}:${side}:${buying}:${selling}`
      : '';
  const [found, setFound] = useState<{
    key: string;
    rate: number;
    rateDate: string | null;
  }>();
  useEffect(() => {
    if (!key) return;
    let live = true;
    void api
      .request<{ data: { rate: number; rateDate?: string | null } }>({
        path: buying
          ? 'purchasing/exchangeRate'
          : selling
            ? 'sales/exchangeRate'
            : 'accounting/exchangeRate',
        query: {
          from: from!,
          to,
          date: date!,
          ...(buying || selling ? {} : { forType, ...(side ? { side } : {}) }),
        },
      })
      .then((answer) => {
        if (live)
          setFound({
            key,
            rate: Number(answer.data.rate),
            rateDate: answer.data.rateDate ?? null,
          });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api, key, from, to, date, forType, side, buying, selling]);
  if (!key || found?.key !== key || !found.rateDate) return undefined;
  if (found.rateDate === date || Number(value) !== found.rate) return undefined;
  return t('accounting.invoiceFx.rateOfDay', { date: dayText(found.rateDate) });
}
