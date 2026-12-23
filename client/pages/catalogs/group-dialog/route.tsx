/** A group opened from the tree or a list in a project of short forms: the same box as "Thêm", filled in. */
import type { ReactElement, ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';

import type { DocumentTypeDescription } from '#components/document-list';
import { recordPath } from '#components/record-page/model';
import { useListData } from '#hooks/use-list-data';
import { useVisibleDescription } from '#lib/visible-type';

import { useDocumentCan } from '../../../routing/document-view-access.js';
import type { CatalogConfig } from '../config.js';
import { catalogModule, type CatalogPlace } from '../modules.js';

import { GroupDialog } from './index.js';

type GroupRecordData = Readonly<Record<string, unknown>> & {
  readonly id: string;
};

export function GroupRecord({
  place,
  config,
  listPath,
  fallback,
}: {
  readonly place: CatalogPlace;
  readonly config: CatalogConfig;
  readonly listPath: string;
  /** What someone who may only read it gets. */
  readonly fallback: ReactNode;
}): ReactNode {
  const { id = '' } = useParams();
  const update = useDocumentCan(config.key, 'update');
  if (update.isPending) return null;
  if (!update.can) return fallback;
  return (
    <GroupEdit
      key={id}
      id={id}
      place={place}
      config={config}
      listPath={listPath}
    />
  );
}

function GroupEdit({
  id,
  place,
  config,
  listPath,
}: {
  readonly id: string;
  readonly place: CatalogPlace;
  readonly config: CatalogConfig;
  readonly listPath: string;
}): ReactElement | null {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${config.key}`,
    { remember: true },
  );
  const description = useVisibleDescription(config.key, described.data?.data);
  // Read once for the box: a later change by someone else is told at the save, not typed over what is here.
  const read = useListData<{ data: GroupRecordData }>(
    recordPath(config.key, id),
  );
  if (!description || !read.data) return null;
  const close = (): void => {
    const kept = new URLSearchParams(params);
    for (const key of [...kept.keys()])
      if (key.startsWith('log')) kept.delete(key);
    const search = kept.size ? `?${kept}` : '';
    void navigate({ pathname: listPath, search }, { replace: true });
  };
  return (
    <GroupDialog
      config={config}
      tone={catalogModule(place.module).tone}
      description={description}
      record={read.data.data}
      onClose={close}
    />
  );
}
