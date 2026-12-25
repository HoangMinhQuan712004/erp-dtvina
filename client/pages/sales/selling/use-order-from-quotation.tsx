import { useApiClient } from '@nocobase/app-client';
import { useState, type ReactElement } from 'react';
import { useNavigate } from 'react-router';

import { FROM_QUOTATION_PARAM, ORDER_PATH } from './config.js';
import { ExpiredOrderDialog } from './order-expired.js';

/** "Đặt đơn bán" from a quotation: one past its last day asks for a new day first. */
export function useOrderFromQuotation(
  quotationId: string,
  number: string,
): { readonly start: () => void; readonly dialog: ReactElement | null } {
  const api = useApiClient();
  const navigate = useNavigate();
  const [expired, setExpired] = useState<{
    readonly since: string;
    readonly canChange: boolean;
  }>();
  const open = (): void =>
    void navigate({
      pathname: `${ORDER_PATH}/new`,
      search: `?${FROM_QUOTATION_PARAM}=${encodeURIComponent(quotationId)}`,
    });
  const start = async (): Promise<void> => {
    try {
      const { data } = await api.request<{
        data: {
          expired: { since: string } | null;
          canChangeValidTill: boolean;
        };
      }>({
        path: `sales/quotations/${encodeURIComponent(quotationId)}/orderable`,
      });
      if (data.expired) {
        setExpired({
          since: data.expired.since,
          canChange: data.canChangeValidTill,
        });
        return;
      }
    } catch {
      // The order form asks the server again at "Xác nhận".
    }
    open();
  };
  return {
    start: () => void start(),
    dialog: expired ? (
      <ExpiredOrderDialog
        recordId={quotationId}
        number={number}
        since={expired.since}
        canChange={expired.canChange}
        onClose={() => setExpired(undefined)}
        onDone={() => {
          setExpired(undefined);
          open();
        }}
      />
    ) : null,
  };
}
