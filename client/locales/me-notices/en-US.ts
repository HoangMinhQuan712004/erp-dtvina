/** The English words of `vi-VN.ts`. */
const meNotices = {
  title: 'Personal notices',
  templates: {
    category: 'Account',
    recipients: 'The owner of the key',
    adminRecipients: 'System administrators',
    apiKeyExpiring: {
      name: 'An API key is about to expire',
      trigger: 'Seven days before a key of the person expires',
    },
    adminReport: {
      name: 'A person asks the administrators for help',
      trigger: 'A person without a unit presses "Report to administrators"',
    },
    accountRecipients: 'The owner of the account',
    passwordReset: {
      name: 'Somebody else reset your password',
      trigger: 'Another person sets a new password for the account',
    },
    emailChanged: {
      name: 'Somebody else changed your email',
      trigger: "Another person changes the account's email",
    },
    variables: {
      name: 'The name of the key',
      days: 'Days left',
      person: 'The person who asks',
    },
  },
  notices: {
    passwordReset: {
      title: 'Your password was reset',
      body: '{{person}} set a new password for your account and your sessions were ended. If you did not ask for this, tell an administrator.',
    },
    emailChanged: {
      title: 'Your email was changed',
      body: '{{person}} changed the email of your account and your sessions were ended. If you did not ask for this, tell an administrator.',
    },
    apiKeyExpiring: {
      title: 'An API key is about to expire',
      body: 'The key "{{name}}" expires in {{days}} days. Renew it so the programs that use it do not stop.',
    },
    adminReport: {
      title: '{{person}} asks for help with their account',
      body: '{{person}} is not placed in any unit. Place them in a unit under Settings, Organization.',
    },
  },
};

export default meNotices;
