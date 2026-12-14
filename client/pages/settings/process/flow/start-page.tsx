import { templateGraph, type FlowGraph } from '@erp2/approval-graph';
import { useApiClient } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  GitBranch,
  ListChecks,
  Plus,
  UserCheck,
} from 'lucide-react';
import { useState, type ReactElement } from 'react';

import { cx } from './cx.js';

import { useSuggestions, type Suggestion, type TypeFlow } from './data.js';

/**
 * A type with no flow yet (docs/design/luong-duyet-dag.md, 5.2; mock 04, 05): one question, "Ai duyệt …?", and the
 * ways to start: three ready-made flows, a copy of another type's flow, or an empty diagram. Whatever is picked lands on
 * the diagram unsaved; the save bar offers "Lưu luồng" after it. Above the templates sits the box where a sentence is
 * typed for the AI (`describe`, đợt 2b, mock 04): the page gives it only when the AI door for building flows is open.
 */
export function StartPage({
  type,
  title,
  onStart,
  onLearn,
  describe,
}: {
  readonly type: string;
  readonly title: string;
  readonly onStart: (graph: FlowGraph) => void;
  /** Names of people and units a copied flow mentions, so its cards can say them. */
  readonly onLearn: (refs: TypeFlow['refs']) => void;
  /** The sentence box (`DescribeBox`), when the person may use it. */
  readonly describe?: ReactElement | null;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const api = useApiClient();
  const suggestions = useSuggestions(type, true).data?.data ?? [];
  const [copying, setCopying] = useState(false);
  const [failed, setFailed] = useState(false);
  const words = { head: t('luongDuyet.tpl.head'), up: t('luongDuyet.tpl.up') };
  const find = (id: Suggestion['id']): Suggestion | undefined =>
    suggestions.find((item) => item.id === id);
  const ranges = find('ranges');
  const bound = ranges?.bound ?? 20_000_000;
  const money = (value: number): string =>
    value % 1_000_000 === 0
      ? t('luongDuyet.tpl.million', { n: value / 1_000_000 })
      : new Intl.NumberFormat(i18n.language).format(value);
  const copy = find('copy');

  const copyFrom = async (other: string) => {
    setFailed(false);
    try {
      const result = await api.request<{ data: TypeFlow }>({
        path: `approvals/types/${encodeURIComponent(other)}/flow`,
      });
      onLearn(result.data.refs);
      onStart(result.data.graph);
    } catch {
      setFailed(true);
    }
  };

  const rows: {
    key: string;
    icon: typeof UserCheck;
    title: string;
    sub: string;
    disabled?: boolean;
    onClick: () => void;
  }[] = [
    {
      key: 'one',
      icon: UserCheck,
      title: t('luongDuyet.tpl.one'),
      sub: t('luongDuyet.tpl.oneSub'),
      onClick: () => onStart(templateGraph('one', words)),
    },
    {
      key: 'two',
      icon: ListChecks,
      title: t('luongDuyet.tpl.two'),
      sub: t('luongDuyet.tpl.twoSub'),
      onClick: () => onStart(templateGraph('two', words)),
    },
    {
      key: 'ranges',
      icon: GitBranch,
      title: t('luongDuyet.tpl.ranges'),
      sub: ranges?.field
        ? t('luongDuyet.tpl.rangesSub', { bound: money(bound) })
        : t('luongDuyet.tpl.rangesNone'),
      disabled: !ranges?.field,
      onClick: () =>
        onStart(
          templateGraph('ranges', words, {
            ...(ranges?.field ? { field: ranges.field } : {}),
            bound,
          }),
        ),
    },
    {
      key: 'copy',
      icon: Copy,
      title: t('luongDuyet.tpl.copy'),
      sub: copy?.types?.length
        ? t('luongDuyet.tpl.copySub')
        : t('luongDuyet.tpl.copyNone'),
      disabled: !copy?.types?.length,
      onClick: () => setCopying(true),
    },
    {
      key: 'blank',
      icon: Plus,
      title: t('luongDuyet.tpl.blank'),
      sub: t('luongDuyet.tpl.blankSub'),
      onClick: () =>
        onStart({
          schema: 2,
          nodes: [
            { id: 'start', kind: 'start', next: 'end' },
            { id: 'end', kind: 'end' },
          ],
        }),
    },
  ];

  return (
    <div
      className='mx-auto grid w-full max-w-xl content-start gap-4 px-4 py-6'
      data-flow-start=''
    >
      <h2 className='text-14 font-semibold'>
        {t('luongDuyet.tpl.ask', { title })}
      </h2>
      {copying ? (
        <>
          <button
            type='button'
            className='flex w-fit items-center gap-1 text-14 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11'
            onClick={() => setCopying(false)}
          >
            <ChevronLeft aria-hidden='true' className='size-4' />
            {t('luongDuyet.tpl.back')}
          </button>
          <ul className='divide-y rounded-lg border bg-card'>
            {copy?.types?.map((item) => (
              <li key={item.type}>
                <button
                  type='button'
                  className='flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left text-14 outline-none hover:bg-accent focus-visible:bg-accent'
                  onClick={() => void copyFrom(item.type)}
                >
                  {t(item.title, { defaultValue: item.type })}
                  <ChevronRight
                    aria-hidden='true'
                    className='size-4 text-muted-foreground'
                  />
                </button>
              </li>
            ))}
          </ul>
          {failed ? (
            <p className='text-13 text-destructive'>
              {t('luongDuyet.tpl.copyFailed')}
            </p>
          ) : null}
        </>
      ) : (
        <>
          {describe}
          <p className='text-13 text-muted-foreground'>
            {t('luongDuyet.tpl.or')}
          </p>
          <ul className='divide-y rounded-lg border bg-card'>
            {rows.map((row) => (
              <li key={row.key}>
                <button
                  type='button'
                  data-template={row.key}
                  disabled={row.disabled}
                  className={cx(
                    'flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left outline-none hover:bg-accent focus-visible:bg-accent disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent',
                  )}
                  onClick={row.onClick}
                >
                  <row.icon
                    aria-hidden='true'
                    className='size-4 shrink-0 text-muted-foreground'
                  />
                  <span className='grid min-w-0 flex-1 gap-0.5'>
                    <span className='text-14 font-semibold'>{row.title}</span>
                    <span className='text-12 text-muted-foreground'>
                      {row.sub}
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden='true'
                    className='size-4 shrink-0 text-muted-foreground'
                  />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
