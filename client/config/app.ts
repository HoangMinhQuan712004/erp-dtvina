import { defineAppConfig, type AppConfigFactory } from '@nocobase/app-client';

const app: AppConfigFactory<{ title: string }> = defineAppConfig(
  (_runtime) => ({
    // Owner order 2026-12-28: the product is shown as DT Vina ERP (config.yml client.app.title wins when set).
    title: 'DT Vina ERP',
  }),
);
export default app;
