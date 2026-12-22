import { defineAppConfig, type AppConfigFactory } from '@nocobase/app-client';

const app: AppConfigFactory<{ title: string }> = defineAppConfig(
  (_runtime) => ({
    // Owner order 2026-12-09: the product is shown as Quốc Thắng ERP (config.yml client.app.title wins when set).
    title: 'Quốc Thắng ERP',
  }),
);
export default app;
