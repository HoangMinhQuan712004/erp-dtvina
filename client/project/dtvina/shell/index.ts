import type { ComponentProps, ComponentType } from 'react';

import { underTest } from '../../../../server/features/project.js';
import {
  AppSidebar,
  AppSidebarToggle,
} from '../../../layouts/components/app-sidebar.js';
import { DtvSidebar } from './dtv-sidebar.js';
import { DtvToggle } from './dtv-toggle.js';

/** Whether the menu is DT Vina's single column. The core's own tests draw the core's (`underTest`). */
export const SINGLE_COLUMN = !underTest;

/** `wide`: the page on screen takes the whole width (`WORKSPACE_PAGES`). */
type With<T extends ComponentType<never>> = ComponentType<
  ComponentProps<T> & { readonly wide?: boolean }
>;

/** The side of the application's shell. */
export const ShellSidebar: With<typeof AppSidebar> = SINGLE_COLUMN
  ? DtvSidebar
  : AppSidebar;

/** The button of the header that opens it or puts it away. */
export const ShellSidebarToggle: With<typeof AppSidebarToggle> = SINGLE_COLUMN
  ? DtvToggle
  : AppSidebarToggle;
