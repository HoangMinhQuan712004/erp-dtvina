import type { ReactElement } from 'react';

import { useFeatureOff } from '#lib/features';

import { GeneralSettingsPage } from './page.js';
import { ShortSettingsPage } from './short.js';

export default function GeneralManufacturingSettings(): ReactElement {
  return useFeatureOff('fullEntry') ? (
    <ShortSettingsPage group='manufacturing' />
  ) : (
    <GeneralSettingsPage group='manufacturing' />
  );
}
