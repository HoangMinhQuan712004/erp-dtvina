import { useCallback, useEffect, useState } from 'react';

/**
 * The line whose price an updateItems refusal points at (`metadata.location`): its box is marked and takes the cursor,
 * as on the order's form (#287). `point(error, keys)` takes the keys of the lines as they were sent.
 */
export function useRefusedPrice(idOf: (key: string) => string) {
  const [refused, setRefused] = useState<{ readonly key: string }>();
  useEffect(() => {
    if (refused) document.getElementById(idOf(refused.key))?.focus();
    // Only a new refusal moves the cursor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refused]);
  const point = useCallback((error: unknown, keys: readonly string[]): void => {
    const location = (
      error as {
        metadata?: { location?: { field?: string; row?: number } };
      } | null
    )?.metadata?.location;
    const key =
      location?.field === 'rate' ? keys[(location.row ?? 0) - 1] : undefined;
    setRefused(key === undefined ? undefined : { key });
  }, []);
  return {
    refusedKey: refused?.key,
    point,
    clear: useCallback(() => setRefused(undefined), []),
  };
}
