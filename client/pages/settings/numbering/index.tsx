import { usePageBreadcrumb } from '@nocobase/app-client';
import { useTranslation } from '@nocobase/i18n/client';
import { ListOrdered } from 'lucide-react';
import type { ReactElement } from 'react';
import { Outlet, useLocation, useSearchParams } from 'react-router';

import { EmptyState } from '#components/empty-state';
import { Loading } from '#components/loading';
import { PageContainer } from '#components/page-container';
import { useListData, buildListPath } from '#hooks/use-list-data';

import { SettingsError } from '../shared.js';
import {
  NUMBERING_TONE,
  useConditionFields,
  useNumberingType,
  useTypeTitle,
  type ConditionField,
} from './data.js';
import { NumberingTable } from './list.js';
import { PARAM, today, type NumberingTypeState } from './model.js';

/** What the drawers over the page read: the type on screen, and how to refresh it after a change. */
export interface NumberingOutlet {
  readonly state: NumberingTypeState | undefined;
  readonly title: string;
  readonly date: string;
  readonly unitId: string | null;
  readonly fields: readonly ConditionField[] | undefined;
  /** The type's fields are still being read: a condition shows a placeholder, never its field and choice codes. */
  readonly fieldsLoading: boolean;
  readonly reload: () => void;
  /** Why the type could not be read; a drawer opened on it goes back to the page, which explains it. */
  readonly error: unknown;
}

/**
 * System settings → Document numbering (docs/design/lam-lai-5-module.md, "Vòng 2"): one table for every type, so the
 * next number of each is seen at a glance. The next number is big, "Cho nhập số tay" is a switch in the row, a type with
 * several patterns lists them as indented rows that say when they apply, and a click on a pattern opens its drawer. The
 * type, search and the pattern being replaced stay in the URL for the drawers.
 */
export default function NumberingPage(): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const titleOf = useTypeTitle();
  const date = params.get(PARAM.date) || today();
  const overview = useListData<{ data: readonly NumberingTypeState[] }>(
    buildListPath('numbering/overview', {
      date: params.get(PARAM.date) ?? undefined,
    }),
    { keepPreviousData: true },
  );
  const type = params.get(PARAM.type);
  const unitId = params.get(PARAM.unit);
  const state = useNumberingType(type, {
    date: params.get(PARAM.date) ?? undefined,
    unitId,
  });
  const listed = overview.data?.data ?? [];
  const summary = listed.find((item) => item.type === type);
  const title = summary ? titleOf(summary) : (type ?? '');
  const { fields, loading: fieldsLoading } = useConditionFields(
    type,
    summary?.kind,
  );

  usePageBreadcrumb(null);

  const reload = () => {
    state.reload();
    overview.reload();
  };
  const outlet: NumberingOutlet = {
    state: state.data?.data,
    title,
    date,
    unitId,
    fields,
    fieldsLoading,
    reload,
    error: state.error,
  };

  return (
    <PageContainer className='@container/num flex flex-col gap-3 space-y-0'>
      <SettingsError error={overview.error} retry={overview.reload} />
      {!overview.data && !overview.error ? (
        <Loading />
      ) : overview.data && !listed.length ? (
        <section className='rounded-lg border bg-card p-6'>
          <EmptyState
            icon={ListOrdered}
            tone={NUMBERING_TONE}
            title={t('numbering.admin.empty.title')}
          />
        </section>
      ) : overview.data ? (
        <NumberingTable
          types={listed}
          query={params.get(PARAM.search) ?? ''}
          onQuery={(value) => {
            const next = new URLSearchParams(params);
            if (value) next.set(PARAM.search, value);
            else next.delete(PARAM.search);
            setParams(next, { replace: true });
          }}
          reload={reload}
          pathname={pathname}
        />
      ) : null}
      <Outlet context={outlet} />
    </PageContainer>
  );
}
