import {
  defineAppConfig,
  envBoolean,
  envInteger,
  envString,
  type AppConfigFactory,
} from '@nocobase/app-server/config';

/**
 * Reading the customers' answers from the company mailbox (server/sales/mail-inbox.ts), under `mailInbox:` in
 * config.yml. Everything is optional: the server and account are taken from the SMTP sender the email channel uses
 * (`smtp.x` is read at `imap.x:993`); these keys override that, and `enabled: false` turns reading off.
 */
export interface MailInboxConfig {
  readonly enabled: boolean;
  readonly host?: string;
  readonly port?: number;
  readonly secure?: boolean;
  readonly user?: string;
  readonly password?: string;
  /** The address customers answer to; the sender's `from` when empty. */
  readonly address?: string;
}

const mailInbox: AppConfigFactory<MailInboxConfig> = defineAppConfig({
  defaults: { enabled: true },
  env: {
    MAIL_INBOX_ENABLED: envBoolean('enabled', {
      description: "Read customers' answers from the company mailbox.",
    }),
    MAIL_INBOX_HOST: envString('host', { description: 'IMAP server.' }),
    MAIL_INBOX_PORT: envInteger('port', { description: 'IMAP port.' }),
    MAIL_INBOX_SECURE: envBoolean('secure', {
      description: 'TLS from the start of the IMAP connection.',
    }),
    MAIL_INBOX_USER: envString('user', { description: 'IMAP account.' }),
    MAIL_INBOX_PASSWORD: envString('password', {
      description: 'IMAP password.',
    }),
    MAIL_INBOX_ADDRESS: envString('address', {
      description: 'The address customers answer to.',
    }),
  },
});

export default mailInbox;
