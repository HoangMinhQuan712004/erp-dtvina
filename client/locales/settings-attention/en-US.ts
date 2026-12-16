/** The English words of `vi-VN.ts`. */
const settingsAttention = {
  unknown:
    'The state of the modules could not be read, so what needs a look is not known.',
  retry: 'Try again',
  later: 'Later',
  more_one: 'and {{count}} more below',
  more_other: 'and {{count}} more below',
  calm: 'Nothing needs a look.',
  stuck: {
    label: 'Work is stuck',
    unit: {
      noHead_one: '{{count}} document is waiting because {{unit}} has no head',
      noHead_other:
        '{{count}} documents are waiting because {{unit}} has no head',
      noReceiver_one:
        '{{count}} document is waiting because nobody in {{unit}} can take it',
      noReceiver_other:
        '{{count}} documents are waiting because nobody in {{unit}} can take them',
      approverDisabled_one:
        '{{count}} document of {{unit}} waits for an approver whose account is off',
      approverDisabled_other:
        '{{count}} documents of {{unit}} wait for an approver whose account is off',
    },
    generic: {
      noHead_one: '{{count}} document is waiting because a unit has no head',
      noHead_other:
        '{{count}} documents are waiting because a unit has no head',
      noReceiver_one:
        '{{count}} document is waiting because nobody can take it',
      noReceiver_other:
        '{{count}} documents are waiting because nobody can take them',
      approverDisabled_one:
        '{{count}} document waits for an approver whose account is off',
      approverDisabled_other:
        '{{count}} documents wait for an approver whose account is off',
    },
    effect: {
      noHead:
        'Nobody takes the “Unit head” step. Set a head and the documents have someone to act on them.',
      noReceiver:
        'Nobody in this unit can take work sent to it. Add a receiver or change where it goes.',
      approverDisabled:
        'The approver’s account is off, so the documents sit still. Change the approver or delegate.',
    },
    others_one: '{{count}} other unit is stuck too.',
    others_other: '{{count}} other units are stuck too.',
    button: { setHead: 'Set the head', open: 'Open the unit' },
  },
  company: {
    label: 'Missing',
    taxId: 'Tax ID',
    address: 'Address',
    missingBoth: 'Tax ID and address are missing',
    missing: { taxId: 'Tax ID is missing', address: 'Address is missing' },
    titleBoth: 'No tax ID and no address',
    title: { taxId: 'No tax ID', address: 'No address' },
    effect:
      'Without it sales invoices cannot be issued and the VAT return cannot be made.',
    effectPlain: 'Without it the header of printed documents is incomplete.',
    button: 'Fill in',
  },
  fresh: {
    label: 'Start here',
    title: 'Enter the company’s real name, tax ID and address',
    effect: 'These print on every invoice, payment voucher and tax return.',
    effectPlain: 'These print at the head of every document.',
  },
  noUnit: {
    say_one: '{{count}} person is in no unit',
    say_other: '{{count}} people are in no unit',
    button: 'Place in a unit',
  },
  invitations: {
    say_one: '{{count}} invitation expired and nobody accepted it',
    say_other: '{{count}} invitations expired and nobody accepted them',
    button: 'Send again',
  },
  push: {
    say_one: '{{count}} person has not turned on push on any device',
    say_other: '{{count}} people have not turned on push on any device',
    label: 'Do this first',
    button: 'Send reminder',
    view: 'See channels',
  },
  noUnits: { say: 'No units yet', button: 'Add unit' },
  noRoles: { say: 'No role for any job yet', button: 'Create role' },
  onlyYou: { say: 'Only you so far', button: 'Add people' },
};

export const companyPage = {
  complete: 'Enough information to print on documents and file the tax return.',
  fill: { taxId: 'Enter the tax ID', address: 'Enter the address' },
  tabs: { info: 'Information', log: 'Log' },
  printedWith: 'Documents print with the letter head {{name}}',
  noLetterHead: 'Documents print with the company details above',
  bar: {
    edited: 'Edited {{name}}',
    editedMany: 'Edited {{count}} fields',
    follows: 'The header on the right changed with it',
    failed: 'Not saved: {{count}} field to fix',
  },
  numbers: {
    numberFormat: 'Number format',
    currencyPrecision: 'Decimals of money',
    floatPrecision: 'Decimals of quantity and unit price',
    roundingMethod: 'Rounding',
    useNumberFormatFromCurrency: "Follow the currency's format",
    follow: 'Follow the format',
    on: 'On',
    off: 'Off',
  },
  changeLetterHead: 'Change letter heads in Printing',
  log: {
    fill: 'Filled in',
    edit: 'Changed',
    clear: 'Cleared',
    time: 'Time',
    actor: 'Done by',
    change: 'Change',
    system: 'System',
    empty: 'Nothing has been changed yet',
    emptyHint:
      'Each save of the company information shows here, with who did it and the values before and after.',
    more: 'Show more',
  },
};

export default settingsAttention;
