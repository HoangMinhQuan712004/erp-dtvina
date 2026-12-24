import type { SortingState } from '@tanstack/react-table';

import {
  parseConditions,
  type FilterCondition,
} from '#components/data-table/filter-model';
import { readTableUrlState } from '#hooks/use-table-url-state';

/**
 * The request behind the Users list, from its address. The list and the profile's Trước and Sau
 * (docs/design/roles-page-ui.md, mục 4, "Danh sách rộng") both read `GET /api/erp/users` through this, so the profile
 * walks exactly the people the list shows, in its order.
 */

/** Columns the `erp/users` route sorts by; every data column is one of them (owner's rule 2026-11-21). */
export const USER_SORT_COLUMNS = [
  'name',
  'username',
  'email',
  'primaryUnit',
  'roles',
  'status',
  'lastSignInAt',
  'createdAt',
];

export const USER_PAGE_SIZE = 20;
export const USER_PAGE_SIZES = [20, 50, 100];

/** The values of a choice condition on `name`. */
export function choicesOf(
  conditions: readonly FilterCondition[],
  name: string,
): readonly string[] {
  const value = conditions.find((item) => item.field === name)?.value;
  return Array.isArray(value) ? (value as readonly string[]) : [];
}

/**
 * The parameters of `GET /api/erp/users` for the list's state. With no state condition the list keeps to active
 * accounts (the disabled ones are the archive); both states drop the parameter.
 */
export function userListParams({
  conditions,
  query,
  page,
  pageSize,
  roleScope,
  role,
  sorting,
}: {
  readonly conditions: readonly FilterCondition[];
  readonly query: string;
  readonly page: number;
  readonly pageSize: number;
  readonly roleScope: string;
  readonly role: string;
  readonly sorting: SortingState;
}): URLSearchParams {
  const statuses = choicesOf(conditions, 'status').filter(
    (value) => value === 'enabled' || value === 'disabled',
  );
  return new URLSearchParams({
    page: String(page),
    pageSize: String(pageSize),
    ...(query ? { q: query } : {}),
    ...(statuses.length === 0
      ? { status: 'enabled' }
      : statuses.length === 1
        ? { status: statuses[0] }
        : {}),
    ...(choicesOf(conditions, 'unit')[0]
      ? { unit: choicesOf(conditions, 'unit')[0] }
      : {}),
    ...(choicesOf(conditions, 'signIn').includes('never')
      ? { signIn: 'never' }
      : {}),
    ...(roleScope ? { roleScope } : {}),
    ...(role ? { role } : {}),
    ...(sorting[0]
      ? { sort: sorting[0].id, order: sorting[0].desc ? 'desc' : 'asc' }
      : {}),
  });
}

/** The list's state read from its public address keys (`USER_LIST_KEYS`), as the list itself reads it. */
export function userListState(search: URLSearchParams): {
  readonly page: number;
  readonly pageSize: number;
  /** `GET /api/erp/users` for a page of this list. */
  readonly pathOf: (page: number) => string;
} {
  const { paginationState, sortingState } = readTableUrlState(search, {
    defaultPageSize: USER_PAGE_SIZE,
    pageSizeOptions: USER_PAGE_SIZES,
    sortColumns: USER_SORT_COLUMNS,
  });
  const base = {
    conditions: parseConditions(search.get('filter')),
    query: search.get('q') ?? '',
    pageSize: paginationState.pageSize,
    roleScope: search.get('roleScope') ?? '',
    role: search.get('role') ?? '',
    sorting: sortingState,
  };
  return {
    page: paginationState.pageIndex + 1,
    pageSize: paginationState.pageSize,
    pathOf: (page) => `erp/users?${userListParams({ ...base, page })}`,
  };
}
