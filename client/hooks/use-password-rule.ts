import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

/**
 * The shortest password the server takes (`GET /erp/passwordRule`, public), for the line under a new-password field.
 * Undefined until it answers, and when it cannot: the server still refuses a short password then.
 */
export function usePasswordMinLength(): number | undefined {
  const api = useApiClient();
  const [minimum, setMinimum] = useState<number>();
  useEffect(() => {
    let live = true;
    api
      .request<{ data: { minLength: number } }>({ path: 'erp/passwordRule' })
      .then((answer) => {
        if (live) setMinimum(answer.data.minLength);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [api]);
  return minimum;
}
