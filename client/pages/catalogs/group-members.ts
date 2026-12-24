/** The records of a group: which groups open on them, and the read the tab and its count share. */
import { useListData } from '#hooks/use-list-data';

/** The groups that open on their records, and what they hold. */
export const GROUP_MEMBERS = {
  itemGroup: 'item',
  customerGroup: 'customer',
  supplierGroup: 'supplier',
} as const;

export type MemberGroup = keyof typeof GROUP_MEMBERS;

export const isMemberGroup = (key: string): key is MemberGroup =>
  key in GROUP_MEMBERS;

interface Listed {
  readonly items: readonly Record<string, unknown>[];
  readonly total?: number;
  readonly refs?: {
    readonly catalogs?: Readonly<
      Record<string, Readonly<Record<string, { readonly name?: string }>>>
    >;
  };
}

/** The most one list answers; a larger group says how many it has. */
const MOST = 100;

/** The records of the group and of the groups under it; the tab's count reads the same answer. */
export function useGroupMembers(
  type: string,
  id: string,
  active: boolean,
): {
  readonly found: Listed | undefined;
  readonly failed: boolean;
} {
  const member = isMemberGroup(type) ? GROUP_MEMBERS[type] : 'item';
  const filter = JSON.stringify([
    { field: type, op: 'in', value: [id], descendants: true },
  ]);
  const read = useListData<{ data: Listed }>(
    `documents/${member}/records?${new URLSearchParams({ filter, limit: String(MOST) })}`,
    { active, scopes: [`documents/${member}`] },
  );
  return { found: read.data?.data, failed: Boolean(read.error) };
}
