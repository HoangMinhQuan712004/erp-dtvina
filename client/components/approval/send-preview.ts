/** "Gửi đi sẽ qua ai": asked 400 ms after the typing stops; the last answer stays while the next is read. */
import { useApiClient } from '@nocobase/app-client';
import { createContext, useContext, useEffect, useState } from 'react';

import type { RouteGraph, TakenRoute } from './road-branches.js';

interface Member {
  readonly id: string;
  readonly name: string | null;
  readonly delegate: {
    readonly id?: string;
    readonly name: string | null;
  } | null;
}

export interface SendPreview {
  /** The type asked about (added here; the answer does not repeat it). */
  readonly type: string;
  /** What the kind of paper is called: a translation key or the words themselves. */
  readonly typeTitle?: string;
  readonly submitter: { readonly id: string; readonly name: string | null };
  readonly approval: {
    readonly steps: readonly {
      readonly index: number;
      readonly node?: string | null;
      readonly title: string;
      readonly status: string;
      readonly error: { readonly message: string } | null;
      readonly after?: readonly number[];
      readonly dueAfterHours?: number | null;
      readonly returnTo?: string | number | null;
      readonly groups: readonly {
        readonly mode?: string;
        readonly quorum?: number | null;
        readonly members: readonly Member[];
      }[];
    }[];
    readonly graph?: RouteGraph | null;
    readonly route?: TakenRoute | null;
  } | null;
  readonly blocked: boolean;
  readonly problems: readonly {
    readonly code: string;
    readonly message: string;
    readonly node: string | null;
  }[];
  readonly downstream: readonly {
    readonly stepId: string;
    readonly title: string;
    readonly unit: { readonly id: string; readonly title: string } | null;
  }[];
}

/** Where a form tells the drawer what its lines add up to: the totals are not among the header values it asks with. */
export const SendEstimateContext = createContext<
  ((estimate: Readonly<Record<string, number>> | undefined) => void) | null
>(null);

/** For the body of a form that works out its totals: a flow that splits on the amount then answers for this one. */
export function useSendEstimate(
  figures:
    { readonly grandTotal: number; readonly netTotal: number } | undefined,
): void {
  const report = useContext(SendEstimateContext);
  const grandTotal = figures?.grandTotal;
  const netTotal = figures?.netTotal;
  useEffect(() => {
    report?.(
      grandTotal === undefined || netTotal === undefined
        ? undefined
        : { grandTotal, netTotal },
    );
  }, [report, grandTotal, netTotal]);
}

export function useSendPreview(
  type: string,
  values: Readonly<Record<string, unknown>> | undefined,
  /** The goods on the lines (`goodsOf`): asked again when the list changes, not when a quantity does. */
  items?: string,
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
          json: {
            type,
            values: JSON.parse(asked) as unknown,
            ...(items === undefined
              ? {}
              : { items: JSON.parse(items) as unknown }),
          },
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
  }, [api, type, asked, items]);
  return found;
}

/**
 * The goods a paper being typed is about, as one comparable word: its lines' and, for a work order, its own. Undefined
 * for a paper that names none anywhere.
 */
export function goodsOf(draft: {
  readonly values: Readonly<Record<string, unknown>>;
  readonly lines: Readonly<
    Record<
      string,
      readonly { readonly values: Readonly<Record<string, unknown>> }[]
    >
  >;
}): string | undefined {
  const tables = Object.values(draft.lines);
  if (!tables.length) return undefined;
  const rows = tables.flat();
  const found = [draft.values, ...rows.map((row) => row.values)].flatMap(
    (values) => {
      const id = values.itemCode ?? values.itemId;
      return typeof id === 'string' && id ? [id] : [];
    },
  );
  return JSON.stringify([...new Set(found)].sort());
}

/**
 * The person Gửi duyệt asks first, or their stand-in; null when the first step asks several, so the button and the toast
 * say "Gửi duyệt" rather than naming one of them.
 */
export function firstApproverOf(preview: SendPreview | undefined) {
  const members = preview?.approval?.steps
    .find((step) => step.status !== 'skipped')
    ?.groups.flatMap((group) => group.members);
  const names = new Set(
    (members ?? []).map((member) => member.delegate?.name ?? member.name),
  );
  return names.size === 1 ? ([...names][0] ?? null) : null;
}

type Words = (key: string, values?: Record<string, unknown>) => string;

/**
 * The button that sends a document and the toast after it, by the road it will really take: nobody to ask is "Xác
 * nhận" and "Đã xác nhận"; somebody is "Gửi <tên> duyệt" and "Đã gửi <tên> duyệt". `preview` is what a new form read
 * about its own values; without it the type's own `submitLabel` stands.
 */
export function sendWording(
  t: Words,
  submitLabel: 'submit' | 'confirm' | undefined,
  preview?: SendPreview,
  name: string | null = firstApproverOf(preview),
): { readonly label: string; readonly sent: string } {
  const nobody =
    preview !== undefined &&
    !preview.blocked &&
    !preview.approval?.steps.some((step) => step.status !== 'skipped');
  if (submitLabel !== 'submit' || nobody)
    return {
      label: t('approval.submit.confirm'),
      sent: t('approval.submit.confirmed'),
    };
  return name
    ? {
        label: t('docRoad.sendTo', { name }),
        sent: t('docRoad.sentTo', { name }),
      }
    : {
        label: t('approval.submit.submit'),
        sent: t('approval.submit.submitted'),
      };
}

/**
 * Whether sending a saved document puts it before somebody, so it does not take effect at the press. False also when the
 * road cannot be read: the question before an irreversible step is then still asked.
 */
export async function waitsForSomeone(
  api: ReturnType<typeof useApiClient>,
  type: string,
  id: string,
): Promise<boolean> {
  try {
    const { data } = await api.request<{ data: SendPreview }>({
      path: 'work/route/preview',
      method: 'POST',
      json: { type, id },
    });
    return (
      data.blocked ||
      Boolean(data.approval?.steps.some((step) => step.status !== 'skipped'))
    );
  } catch {
    return false;
  }
}

/** Who sending a saved document asks first; null when nobody, or when the road cannot be read. */
export async function approverOf(
  api: ReturnType<typeof useApiClient>,
  type: string,
  id: string,
  signal?: AbortSignal,
): Promise<string | null> {
  try {
    const { data } = await api.request<{ data: SendPreview }>({
      path: 'work/route/preview',
      method: 'POST',
      json: { type, id },
      ...(signal ? { signal } : {}),
    });
    return firstApproverOf(data);
  } catch {
    return null;
  }
}
