/**
 * The work order a paper of a list was made from. A paper holds only the order's id: the cells say which ids they draw, and one
 * call names them all (never one call per row).
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type PropsWithChildren,
  type ReactElement,
} from 'react';

import { RecordLink } from '#components/record-link';
import { useListData } from '#hooks/use-list-data';

import { WORK_ORDER_PATH } from '../work-order/model.js';

interface Label {
  readonly id: string;
  readonly number: string;
  readonly itemName: string;
}

interface Labels {
  readonly want: (id: string) => void;
  readonly of: ReadonlyMap<string, Label>;
}

/** As many as one call takes; a list's page holds fewer. */
const MOST = 200;

const Context = createContext<Labels>({ want: () => {}, of: new Map() });

export function OrderLabels({ children }: PropsWithChildren): ReactElement {
  const [ids, setIds] = useState<readonly string[]>([]);
  const pending = useRef(new Set<string>());
  // The cells of one draw ask together.
  const want = useCallback((id: string): void => {
    pending.current.add(id);
    if (pending.current.size > 1) return;
    setTimeout(() => {
      const asked = [...pending.current];
      pending.current.clear();
      setIds((held) => {
        const added = asked.filter((one) => !held.includes(one));
        return added.length ? [...held, ...added].slice(-MOST) : held;
      });
    });
  }, []);
  const rows = useListData<{ data: readonly Label[] }>(
    `manufacturing/workOrders/labels?ids=${ids.map(encodeURIComponent).join(',')}`,
    {
      active: ids.length > 0,
      keepPreviousData: true,
      scopes: ['documents/workOrder'],
    },
  ).data?.data;
  const of = new Map((rows ?? []).map((row) => [row.id, row]));
  return <Context.Provider value={{ want, of }}>{children}</Context.Provider>;
}

function useLabel(id: string): Label | undefined {
  const { want, of } = useContext(Context);
  useEffect(() => {
    if (id) want(id);
  }, [id, want]);
  return of.get(id);
}

export function OrderLink({
  id,
}: {
  readonly id: string;
}): ReactElement | null {
  const label = useLabel(id);
  return label ? (
    <RecordLink
      to={`${WORK_ORDER_PATH}/${encodeURIComponent(id)}`}
      className='font-medium tabular-nums'
    >
      {label.number}
    </RecordLink>
  ) : null;
}

export function OrderItem({ id }: { readonly id: string }): string {
  return useLabel(id)?.itemName ?? '';
}
