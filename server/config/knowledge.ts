import { defineKnowledgeConfig } from '@nocobase/app-plugin-knowledge/config';

// Application-owned since template 2.0.0-beta.11: the template no longer maintains this file or registers it in
// `server/config/index.ts` (it says to add `defineKnowledgeConfig()` when the Knowledge plugin is enabled). The
// application keeps it, so `@nocobase/app-plugin-knowledge` stays in `dependencies`.
export default defineKnowledgeConfig();
