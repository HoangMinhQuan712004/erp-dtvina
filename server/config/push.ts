import { definePushConfig } from '@nocobase/app-plugin-notification-web-push/server';

// push.privateKey (WEB_PUSH_PRIVATE_KEY) is the persistent VAPID key: changing it makes every browser subscribe again.
// push.contact (WEB_PUSH_CONTACT) is the mailto: or https: contact the push services see.
export default definePushConfig();
