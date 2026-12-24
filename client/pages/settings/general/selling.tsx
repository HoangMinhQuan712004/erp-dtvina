import type { ReactElement } from 'react';

import { useFeatureOff } from '#lib/features';

import { GeneralSettingsPage } from './page.js';
import { ShortSettingsPage } from './short.js';

export default function GeneralSellingSettings(): ReactElement {
  return useFeatureOff('fullEntry') ? (
    <ShortSettingsPage group='selling' />
  ) : (
    <GeneralSettingsPage group='selling' />
  );
}
