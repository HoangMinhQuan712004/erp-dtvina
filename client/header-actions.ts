import {
  defineHeaderActionOverrides,
  defineHeaderActions,
  type AppClientHeaderActionDefinition,
  type AppClientHeaderActionOverride,
} from '@nocobase/app-client/plugins';

import { AgentHeaderAction } from './agents/agent-header-action.js';
import { InboxBell } from './layouts/components/inbox-bell.js';

/**
 * The application's own buttons in the header, left of the account menu, beside those its plugins register. Each is
 * `{ name, order, component, auth?, badge? }`; lower `order` goes further left.
 */
export const headerActions: readonly AppClientHeaderActionDefinition[] =
  defineHeaderActions([
    // Application change (2026-11-22, docs/design/sidebar.md "Chuông thông báo"): the bell left of the avatar.
    { name: 'inbox', order: 100, component: InboxBell },
  ]);

/**
 * Hides or replaces a button someone registered, by its name: `{ name: 'inbox', hidden: true }`, or
 * `{ name: 'inbox', component: MyInboxButton }`.
 */
export const headerActionOverrides: readonly AppClientHeaderActionOverride[] =
  defineHeaderActionOverrides([
    // Application change (.agents/rules/agents.md): ✦ only for someone with an agent to chat with, or who manages agents.
    { name: 'agent', component: AgentHeaderAction },
  ]);
