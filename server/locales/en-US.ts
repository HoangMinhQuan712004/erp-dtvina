import type { LocaleResource } from '@nocobase/i18n';

// The application's own server-side wording: the approval notices (server/approval/notify.ts), which are written in
// the application's default language. `approval.notices` holds only the document type, its number, who sent it and
// what to do. Use `overrides` to reword a plugin's.
const enUS = {
  approval: {
    flows: {
      defaultTitle: 'Default flow',
    },
    notices: {
      onBehalfOf: '(delegated by {{from}})',
      assigned: {
        title: 'To approve: {{type}} {{number}}',
        body: '{{submitter}} sent {{type}} {{number}} for your approval.',
      },
      forwarded: {
        title: 'To approve: {{type}} {{number}}',
        body: '{{type}} {{number}} from {{submitter}} now needs your approval.',
      },
      consulted: {
        title: 'Opinion requested: {{type}} {{number}}',
        body: '{{actor}} asks for your opinion on {{type}} {{number}} from {{submitter}}.',
      },
      reminder: {
        title: 'Reminder: {{type}} {{number}}',
        body: '{{type}} {{number}} from {{submitter}} is still waiting for your approval.',
      },
      returned: {
        title: 'Returned: {{type}} {{number}}',
        body: '{{type}} {{number}} was returned to you. Open it to see why.',
      },
      approved: {
        title: 'Approved: {{type}} {{number}}',
        body: '{{type}} {{number}} has been approved.',
      },
      delegation: {
        title: 'Approvals delegated to you',
        body: 'From {{start}} to {{end}}, the approvals of {{from}} come to you.',
      },
    },
  },
  // Work assignment notices (server/assignment/notify.ts): the type to create, the source and its number, the unit and
  // the deadline; never a field value.
  assignment: {
    notices: {
      due: 'Due {{due}}.',
      queued: {
        title: 'Work to dispatch: {{target}} from {{number}}',
        body: 'Create {{target}} from {{source}} {{number}} is waiting in the queue of {{unit}}.',
      },
      assigned: {
        title: 'Work for you: {{target}} from {{number}}',
        body: 'You are assigned to create {{target}} from {{source}} {{number}} ({{unit}}).',
      },
      returned: {
        title: 'Work returned: {{target}} from {{number}}',
        body: '{{actor}} gave back the work to create {{target}} from {{source}} {{number}}. Open it to see why.',
      },
      takenBack: {
        title: 'Work taken back: {{target}} from {{number}}',
        body: '{{actor}} took back the work to create {{target}} from {{source}} {{number}}.',
      },
      cancelled: {
        title: 'Work cancelled: {{target}} from {{number}}',
        body: '{{source}} {{number}} was cancelled or closed; {{target}} no longer needs to be created.',
      },
      dispatchOverdue: {
        title: 'Still to dispatch: {{target}} from {{number}}',
        body: 'Create {{target}} from {{source}} {{number}} has waited in the queue of {{unit}} past its deadline.',
      },
      workOverdue: {
        title: 'Overdue: {{target}} from {{number}}',
        body: 'Create {{target}} from {{source}} {{number}} is past its deadline.',
      },
      escalated: {
        title: 'Overdue work in {{unit}}: {{target}} from {{number}}',
        body: 'Create {{target}} from {{source}} {{number}} in {{unit}} is still not done one deadline after the reminder.',
      },
    },
  },
  // The mention notice (server/record-page/notify.ts): who wrote and on which record, never the comment's text.
  recordComments: {
    notices: {
      mention: {
        title: '{{author}} mentioned you: {{type}} {{number}}',
        body: '{{author}} mentioned you in a comment on {{type}} {{number}}.',
      },
    },
  },
  // Excel import and export (server/excel/): words in files and the Inbox notices; never a value of the file.
  excel: {
    values: { yes: 'Yes', no: 'No' },
    status: {
      draft: 'Draft',
      review: 'In review',
      returned: 'Returned',
      approved: 'Approved',
      active: 'In progress',
      paused: 'Paused',
      completed: 'Completed',
      closed: 'Closed',
      cancelled: 'Cancelled',
    },
    columns: {
      code: 'Code',
      referenceNo: 'Reference number',
      number: 'Number',
      unitId: 'Unit code',
    },
    guide: {
      catalog: 'The code of a record in the catalog',
      choice: 'One of: {{values}}',
      code: 'Key: an existing code updates that record, a new code adds one, empty issues a code',
      reference: 'Required key: rows with the same reference form one document',
      required: 'Required',
      optional: 'Optional, empty keeps the current value',
      unit: 'Unit code, one of your units',
      user: 'Username or email',
      boolean: '{{yes}} or {{no}}',
      date: 'Date, dd/mm/yyyy',
      datetime: 'Date and time, dd/mm/yyyy hh:mm',
      integer: 'Whole number',
      decimal: 'Number',
      text: 'Text, at most {{max}} characters',
      textFree: 'Text',
    },
    templateSuffix: 'template',
    errorSheet: 'Rows not imported',
    errorColumn: 'Why not imported',
    problems: {
      MISSING_KEY: '{{column}} is empty',
      DUPLICATE_IN_FILE: 'The code appears more than once in the file',
      DUPLICATE_KEY: 'More than one record has this key',
      KEY_NOT_VISIBLE: 'A record with this key exists outside what you can see',
      NOT_UPDATABLE: 'You may not update this record',
      NOT_EDITABLE: 'The document is no longer a draft or returned ({{value}})',
      CREATE_DENIED: 'You may not add records of this type',
      REQUIRED: '{{column}} is required',
      INVALID: '{{column}}: "{{value}}" is not valid',
      NOT_A_NUMBER: '{{column}}: "{{value}}" is not a number',
      NOT_A_WHOLE_NUMBER: '{{column}}: "{{value}}" is not a whole number',
      NOT_A_DATE: '{{column}}: "{{value}}" is not a date (dd/mm/yyyy)',
      NOT_A_DATETIME: '{{column}}: "{{value}}" is not a date and time',
      NOT_YES_NO: '{{column}}: "{{value}}" is neither yes nor no',
      TOO_LONG: '{{column}} is too long',
      REF_NOT_FOUND: '{{column}}: "{{value}}" does not exist',
      UNIT_NOT_ALLOWED: '{{column}}: "{{value}}" is not one of your units',
      LINE_FAILED: 'Another row of this document has an error',
      CHANGED_SINCE_PREVIEW: 'Someone changed the record after the preview',
      REJECTED: 'Refused: {{value}}',
    },
    notices: {
      exportReady: {
        title: 'Export ready: {{type}}',
        body: 'Your export of {{rows}} rows of {{type}} is ready to download.',
      },
      exportFailed: {
        title: 'Export failed: {{type}}',
        body: 'Your export of {{type}} stopped on an error. Open it to see why.',
      },
      importDone: {
        title: 'Import #{{seq}} finished: {{type}}',
        body: '{{created}} added, {{updated}} updated, {{failed}} not imported.',
      },
      importFailed: {
        title: 'Import #{{seq}} failed: {{type}}',
        body: 'Your import of {{type}} stopped on an error. Open it to see why.',
      },
      undoDone: {
        title: 'Import #{{seq}} undone: {{type}}',
        body: '{{undone}} records undone, {{skipped}} left as they are.',
      },
    },
  },
  notificationSettings: {
    test: {
      prefix: '[Test]',
      channelTitle: 'Test message from the {{channel}} channel',
      channelBody: 'If you can read this, {{channel}} works.',
    },
    channels: { inbox: 'Inbox', push: 'Push', email: 'Email' },
  },
};

export type AppServerResource = LocaleResource<typeof enUS>;

export default enUS;
