/** "Gửi đi sẽ qua ai": asked 400 ms after the typing stops; the last answer stays while the next is read. */
import { useApiClient } from '@nocobase/app-client';
import { useEffect, useState } from 'react';

import type { RouteGraph, TakenRoute } from './conditions.js';

interface Member {
  readonly id: string;
  readonly name: string | null;
  readonly delegate: { readonly name: string | null } | null;
}

export interface SendPreview {
  /** The type asked about (added here; the answer does not repeat it). */
  readonly type: string;
  readonly submitter: { readonly id: string; readonly name: string | null };
  readonly approval: {
    readonly steps: readonly {
      readonly index: number;
      readonly title: string;
      readonly status: string;
      readonly error: { readonly message: string } | null;
      readonly dueAfterHours?: number | null;
      readonly returnTo?: string | null;
      readonly groups: readonly { readonly members: readonly Member[] }[];
    }[];
    readonly graph?: RouteGraph | null;
    readonly route?: TakenRoute | null;
  } | null;
  readonly blocked: boolean;
  readonly problems: readonly { readonly message: string }[];
  readonly downstream: readonly {
    readonly title: string;
    readonly unit: { readonly id: string; readonly title: string } | null;
  }[];
}

export function useSendPreview(
  type: string,
  values: Readonly<Record<string, unknown>> | undefined,
): SendPreview | undefined {
  const api = useApiClient();
  const [found, setFound] = useState<SendPreview>();
  const asked = values ? JSON.stringify(values) : '';
  useEffect(() => {
    if (!asked) return;
    const request = new AbortController();
    const timer = window.setTimeout(() => {
      api
        .request<{ data: SendPreview }>({
          path: 'work/route/preview',
          method: 'POST',
          json: { type, values: JSON.parse(asked) as unknown },
          signal: request.signal,
        })
        .then((answer) => setFound({ ...answer.data, type }))
        // Without the right to send, or with a value not yet valid, the strip simply does not show.
        .catch(() => undefined);
    }, 400);
    return () => {
      window.clearTimeout(timer);
      request.abort();
    };
  }, [api, type, asked]);
  return found;
}

/** The first person Gửi duyệt asks, or their stand-in. */
export function firstApproverOf(preview: SendPreview | undefined) {
  const member = preview?.approval?.steps.find(
    (step) => step.status !== 'skipped',
  )?.groups[0]?.members[0];
  return member?.delegate?.name ?? member?.name ?? null;
}
