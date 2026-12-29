import { underTest } from '../../../../server/features/project.js';
import { AppSidebar } from '../../../layouts/components/app-sidebar.js';
import { DtvSidebar } from './dtv-sidebar.js';

/** Whether the menu is DT Vina's single column. The core's own tests draw the core's (`underTest`). */
export const SINGLE_COLUMN = !underTest;

/** The side of the application's shell. */
export const ShellSidebar = SINGLE_COLUMN ? DtvSidebar : AppSidebar;
