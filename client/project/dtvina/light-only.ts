import { underTest } from '../../../server/features/project.js';

/**
 * DT Vina is always light (owner, 2026-12-30), whatever the device or a choice kept in the browser says. The dark colours stay in
 * the theme files, so a merge stays clean. The core's tests keep the three colour modes (`underTest`).
 */
export const LIGHT_ONLY = !underTest;
