/** The add page of a card: the short dialog where the company runs the short edition without Kế toán, else the drawer. */
import type { ReactElement } from 'react';

import type { DocumentTypeDescription } from '#components/document-list';
import { useListData } from '#hooks/use-list-data';
import { useFeatureOff } from '#lib/features';
import { useVisibleDescription } from '#lib/visible-type';

import { DocCreateScreen } from '../doc-screen/create-screen.js';
import { ASSET_KEY } from './model.js';
import { ASSET_SCREEN } from './screens.js';
import { ShortAssetDialog } from './short-create.js';

function Short(): ReactElement | null {
  const described = useListData<{ data: DocumentTypeDescription }>(
    `documents/${ASSET_KEY}`,
  );
  const description = useVisibleDescription(ASSET_KEY, described.data?.data);
  return description ? <ShortAssetDialog description={description} /> : null;
}

export default function AssetCreatePage(): ReactElement {
  const short = useFeatureOff('fullEntry');
  const booksOff = useFeatureOff('accounting');
  return short && booksOff ? (
    <Short />
  ) : (
    <DocCreateScreen config={ASSET_SCREEN} />
  );
}
