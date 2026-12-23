/** Vai trò: the table of levels with `fullEntry` off, else (and for `?full=1`) the full page. */
import type { ReactElement } from 'react';
import { useSearchParams } from 'react-router';

import { useFeatureOff } from '#lib/features';

import PermissionsPage from './index.js';
import RoleLevelsBoard from './levels-board.js';

export default function RolesEntry(): ReactElement {
  const short = useFeatureOff('fullEntry');
  const [params] = useSearchParams();
  return short && params.get('full') !== '1' ? <RoleLevelsBoard /> : <PermissionsPage />;
}
