import { createContext } from 'react';

import type { Tone } from '#components/tone';

/**
 * The tone of the subsystem the page on screen belongs to (`#lib/module-map`), set by the App layout; `undefined`
 * outside the business subsystems. A page's title tile takes it (`HeadTile`), so it matches the rail cell.
 */
export const SubsystemToneContext = createContext<Tone | undefined>(undefined);
