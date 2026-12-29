import './theme.css';

import { underTest } from '../../../server/features/project.js';

const DTVINA = { id: 'dtvina', labelKey: 'appearance.themes.dtvina' } as const;

/** The presets a person may pick, DT Vina's first and so the default. The core's tests keep the core's (`underTest`). */
export const withDtvTheme = <const T extends readonly object[]>(
  presets: T,
): readonly [typeof DTVINA, ...T] =>
  (underTest ? presets : [DTVINA, ...presets]) as readonly [
    typeof DTVINA,
    ...T,
  ];
