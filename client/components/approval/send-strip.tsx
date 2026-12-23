/**
 * "Gửi đi sẽ qua ai" under an entry form (mockup dv-q1): asked 400 ms after the typing stops, and only when a header
 * value changed; the last answer stays while the next is read, so nothing jumps.
 */
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useState, type ReactElement } from 'react';

import { PersonAvatar } from '#components/person-avatar';

interface Member {
  readonly id: string;
  readonly name: string | null;
  readonly delegate: { readonly name: string | null } | null;
}

export interface SendPreview {
  readonly submitter: { readonly id: string; readonly name: string | null };
  readonly approval: {
    readonly steps: readonly {
      readonly index: number;
      readonly title: string;
      readonly status: string;
      readonly error: { readonly message: string } | null;
      readonly groups: readonly { readonly members: readonly Member[] }[];
    }[];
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
        .then((answer) => setFound(answer.data))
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

export function SendStrip({
  preview,
}: {
  readonly preview: SendPreview;
}): ReactElement | null {
  const { t } = useTranslation();
  const steps =
    preview.approval?.steps.filter((step) => step.status !== 'skipped') ?? [];
  const units = [
    ...new Set(
      preview.downstream.flatMap((step) =>
        step.unit ? [step.unit.title] : [],
      ),
    ),
  ];
  // Nothing to approve, nothing to show: where the work goes afterwards is not a road of its own.
  if (!steps.length) return null;
  const nodes = [
    {
      key: 'me',
      person: preview.submitter,
      name: preview.submitter.name ?? '',
      under: t('docRoad.youSend'),
    },
    ...steps.map((step) => {
      const member = step.groups[0]?.members[0];
      return {
        key: `step:${step.index}`,
        person: member ?? null,
        name: member?.name ?? t('docRoad.nobody'),
        under: step.title,
      };
    }),
    ...(units.length
      ? [
          {
            key: 'after',
            person: null,
            name: units.join(', '),
            under: [
              ...new Set(preview.downstream.map((step) => t(step.title))),
            ].join(', '),
          },
        ]
      : []),
  ];
  return (
    <div
      data-slot='send-strip'
      className='shrink-0 rounded-xl border bg-card px-4 py-2.5'
    >
      <ol className='flex flex-wrap items-center gap-x-3 gap-y-2'>
        {nodes.map((node, index) => (
          <li key={node.key} className='flex items-center gap-3'>
            {index > 0 ? (
              <span aria-hidden className='h-0.5 w-8 bg-border' />
            ) : null}
            {node.person ? (
              <PersonAvatar
                id={node.person.id}
                name={node.person.name}
                size={24}
                decorative
              />
            ) : null}
            <span className='grid leading-[1.125rem]'>
              <b className='text-sm'>{node.name}</b>
              <span className='text-[0.8125rem] text-muted-foreground'>
                {node.under}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {preview.blocked ? (
        <p className='mt-2 text-sm text-destructive'>
          {preview.problems.map((problem) => problem.message).join(' ')}
        </p>
      ) : null}
    </div>
  );
}
