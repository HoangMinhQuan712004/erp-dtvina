import { useApiClient } from '@nocobase/app-client';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
  type ReactElement,
} from 'react';

import {
  FeaturesContext,
  NOTHING_OFF,
  type FeaturesAnswer,
  type FeaturesState,
} from '#lib/features';

/**
 * Application change (.agents/rules/features.md, "Phần client"): reads `GET /api/features` once when a person is known,
 * beside the permission snapshot (nothing waits for it before being asked), and again after the settings screen saves.
 */
export function FeaturesProvider({
  userId,
  children,
}: PropsWithChildren<{ readonly userId: string | undefined }>): ReactElement {
  const api = useApiClient();
  const [read, setRead] = useState<{
    readonly answer?: FeaturesAnswer;
    readonly failed: boolean;
  }>({ failed: false });
  const latest = useRef(0);
  const reload = useCallback(async (): Promise<void> => {
    const turn = ++latest.current;
    try {
      const result = await api.request<{ data: FeaturesAnswer }>({
        path: 'features',
      });
      // A wrong shape counts as a failed read, never as "nothing is off".
      if (!Array.isArray(result?.data?.disabled))
        throw new Error('GET /api/features answered no list.');
      if (turn === latest.current)
        setRead({ answer: result.data, failed: false });
      // index.html preloads the accounting framework on the next full load only while Kế toán is on (its path answers 404
      // otherwise); this is the answer it reads, kept from the last time.
      try {
        if (result.data.disabled.includes('accounting'))
          localStorage.setItem('erp2.features.accountingOff', '1');
        else localStorage.removeItem('erp2.features.accountingOff');
      } catch {
        // storage refused (private mode): the preload only costs one unread 404
      }
    } catch {
      if (turn === latest.current)
        setRead((before) => ({ answer: before.answer, failed: true }));
    }
  }, [api]);
  useEffect(() => {
    if (userId === undefined) return;
    // The answer arrives in a later task; nothing is set while the effect runs.
    void Promise.resolve().then(reload);
  }, [userId, reload]);

  const signedIn = userId !== undefined;
  const value = useMemo<FeaturesState>(
    () => ({
      status: !signedIn
        ? 'ready'
        : read.answer
          ? 'ready'
          : read.failed
            ? 'failed'
            : 'pending',
      answer: read.answer ?? NOTHING_OFF,
      reload,
      signedIn,
    }),
    [signedIn, read, reload],
  );
  return (
    <FeaturesContext.Provider value={value}>
      {children}
    </FeaturesContext.Provider>
  );
}
