import type { ReactElement } from 'react';

import { useFeatureOff } from '#lib/features';

import { GeneralSettingsPage } from './page.js';
import { ShortSettingsPage } from './short.js';

export default function GeneralBuyingSettings(): ReactElement {
  return useFeatureOff('fullEntry') ? (
    <ShortSettingsPage group='buying' />
  ) : (
    <GeneralSettingsPage group='buying' />
  );
}
