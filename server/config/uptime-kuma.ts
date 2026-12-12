import {
  defineAppConfig,
  envString,
  type AppConfigFactory,
} from '@nocobase/app-server/config';

export interface UptimeKumaConfig {
  /** Address of the Uptime Kuma that watches this application, such as https://uptime.example.com. */
  url: string;
  /** An API key made in Uptime Kuma (Settings › API Keys); `/metrics` takes it as the password of a basic login. */
  apiKey: string;
}

/**
 * The "App mở được" row of System settings › Tình trạng hệ thống reads the monitors of an Uptime Kuma that runs on another
 * machine (docs/design/tinh-trang-2.md, mục 4). Both values are empty by default; while either is empty the row says
 * "Chưa nối" and nothing is asked. No value belongs in the code or in a file that is committed.
 */
const uptimeKuma: AppConfigFactory<UptimeKumaConfig> = defineAppConfig({
  defaults: () => ({ url: '', apiKey: '' }),
  env: {
    UPTIME_KUMA_URL: envString('url', {
      description:
        'Address of the Uptime Kuma server whose /metrics gives the "App mở được" row of Tình trạng hệ thống; empty leaves the row unconnected.',
      required: false,
    }),
    UPTIME_KUMA_API_KEY: envString('apiKey', {
      description: 'API key of that Uptime Kuma (read-only use of /metrics).',
      secret: true,
      required: false,
    }),
  },
});

export default uptimeKuma;
