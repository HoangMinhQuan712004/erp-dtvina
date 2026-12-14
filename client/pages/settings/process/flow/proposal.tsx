import { isGraph, type FlowGraph } from '@erp2/approval-graph';
import { useApiClient } from '@nocobase/app-client';
import { useCan } from '@nocobase/app-plugin-authorization/client';
import { useTranslation } from '@nocobase/i18n/client';
import { Sparkles } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
} from 'react';
import { useSearchParams } from 'react-router';

import { Button } from '#components/ui/button';

import { PROCESS_SETTINGS } from '../data.js';

/**
 * The proposal of an AI agent on a runner, opened from the link it gave (`?proposal=<id>`; `erp2 approval propose`, see
 * `.agents/rules/approval.md`, "AI in the flow page"). The page asks the server for what the agent proposed (only the person it
 * was made for gets it, only until it expires) and puts it on the diagram as ONE unsaved edit, so a single Hoàn tác drops it.
 * A short strip says it is the AI's, how many changes, and offers "Bỏ đề xuất". Nothing is saved: "Lưu luồng" is the page's own.
 */

interface StoredProposal {
  readonly graph: FlowGraph;
  readonly changes: readonly string[];
}

type State =
  | { readonly kind: 'none' }
  | {
      readonly kind: 'placed';
      readonly graph: FlowGraph;
      readonly changes: number;
    }
  | { readonly kind: 'refused'; readonly why: 'expired' | 'cannot' };

export function useProposalOnPage(input: {
  readonly type: string;
  /** The diagram on the page now. */
  readonly graph: FlowGraph;
  /** Puts a diagram on the page as one edit. */
  readonly place: (graph: FlowGraph) => void;
  readonly undo: () => void;
}): {
  /** The strip for the top of the page, or null. */
  readonly strip: ReactElement | null;
  /** Takes `proposal` out of the address: after a save the page opens again on the new version and must not place it twice. */
  readonly forget: () => void;
} {
  const { t } = useTranslation();
  const api = useApiClient();
  // Asked here, not taken from the page: the answer is not in yet on the first render, and "no right" must not be decided by then.
  const edit = useCan({ resource: PROCESS_SETTINGS, action: 'approvalFlows' });
  const [search, setSearch] = useSearchParams();
  const id = search.get('proposal');
  const [state, setState] = useState<State>({ kind: 'none' });
  /** The proposal already answered (placed or refused): a later run of the effect never places it a second time. */
  const done = useRef<string | null>(null);
  const latest = useRef(input);
  useLayoutEffect(() => {
    latest.current = input;
  });
  const forget = useCallback(
    () =>
      setSearch(
        (old) => {
          const out = new URLSearchParams(old);
          out.delete('proposal');
          return out;
        },
        { replace: true },
      ),
    [setSearch],
  );

  useEffect(() => {
    // Without the right to edit nothing is asked or placed (the strip says so, derived below).
    if (!id || done.current === id || edit.isPending || !edit.can) return;
    let live = true;
    api
      .request<{ data: StoredProposal }>({
        path: `ai/approval/proposals/${encodeURIComponent(id)}?type=${encodeURIComponent(latest.current.type)}`,
      })
      .then(
        ({ data }) => {
          if (!live) return;
          done.current = id;
          if (!isGraph(data.graph)) {
            setState({ kind: 'refused', why: 'expired' });
            return;
          }
          latest.current.place(data.graph);
          setState({
            kind: 'placed',
            graph: data.graph,
            changes: data.changes.length,
          });
        },
        () => {
          if (!live) return;
          done.current = id;
          setState({ kind: 'refused', why: 'expired' });
        },
      );
    return () => {
      live = false;
    };
  }, [api, id, edit.can, edit.isPending]);

  const cannot = Boolean(id) && !edit.isPending && !edit.can;
  const shown: State | null = cannot
    ? { kind: 'refused', why: 'cannot' }
    : id && (state.kind === 'placed' || state.kind === 'refused')
      ? state
      : null;
  if (!shown) return { strip: null, forget };
  // "Bỏ đề xuất" is exactly one Hoàn tác, offered only while the diagram is still the proposal.
  const canDrop = shown.kind === 'placed' && input.graph === shown.graph;
  const strip = (
    <div
      role='status'
      data-flow-proposal=''
      className='mx-4 mt-3 flex flex-wrap items-center gap-3 rounded-lg border bg-card px-3 py-2 text-14 md:mx-6'
    >
      <span aria-hidden='true' className='text-primary'>
        <Sparkles className='size-4' />
      </span>
      <p className='min-w-0 flex-1'>
        {shown.kind === 'placed'
          ? t('luongDuyet.ai.proposal.strip', { count: shown.changes })
          : t(`luongDuyet.ai.proposal.${shown.why}`)}
      </p>
      {canDrop ? (
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={() => {
            input.undo();
            forget();
            setState({ kind: 'none' });
          }}
        >
          {t('luongDuyet.ai.proposal.discard')}
        </Button>
      ) : (
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={() => {
            forget();
            setState({ kind: 'none' });
          }}
        >
          {t('luongDuyet.ai.proposal.close')}
        </Button>
      )}
    </div>
  );
  return { strip, forget };
}
