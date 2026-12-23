/** The number on "Công việc": one statement, shared by the rail, the phone bar and the page's tabs. */
import { useApiClient } from '@nocobase/app-client';
import { useQuery } from '@tanstack/react-query';

import { WORK_QUERY } from '#components/assignment/model';

export interface WorkBadge {
  readonly mine: number;
  readonly approvals: number;
  readonly unclaimed: number;
  readonly total: number;
}

export const BADGE_KEY = [...WORK_QUERY, 'badge'] as const;

export function useWorkBadge(): WorkBadge | undefined {
  const api = useApiClient();
  return useQuery({
    queryKey: BADGE_KEY,
    queryFn: ({ signal }) =>
      api.request<{ data: WorkBadge }>({ path: 'work/badge', signal }),
    staleTime: 15_000,
    refetchInterval: 60_000,
    retry: false,
  }).data?.data;
}
