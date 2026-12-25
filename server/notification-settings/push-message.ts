import type { WebPushService } from '@nocobase/app-plugin-notification-web-push/server';

/** The push half of a notice: to every machine the person left on; nothing when they have none. */
export async function pushMessage(
  webPush: WebPushService | undefined,
  userId: string,
  notice: {
    readonly title: string;
    readonly body: string;
    /** With the deployment base path. */
    readonly url: string;
    readonly dedupeKey: string;
  },
): Promise<object | undefined> {
  const devices = await webPush?.subscriptions.forUser(userId).catch(() => []);
  const enabled = (devices ?? []).filter((device) => device.enabled);
  if (!enabled.length) return undefined;
  return {
    to: enabled.map((device) => ({ id: device.id, userId })),
    ...notice,
  };
}
