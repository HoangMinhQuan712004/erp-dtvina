/** Assign To words (Frappe `assign_to`, ToDo; docs/design/assign-to.md); merged by the locale index as `todo`. */
export const todo = {
  block: {
    title: 'Assigned to',
    add: 'Assign to someone',
    empty: 'Not assigned to anyone yet.',
    due: 'Due {{date}}',
    done: 'Done',
    cancel: 'Remove {{name}}',
    viewAll: 'View all {{count}}',
    all: 'Assignments',
    close: 'Close',
    closed: 'Marked as done.',
    removed: 'Removed the assignment of {{name}}.',
    failed: 'Could not change the assignment of {{name}}.',
  },
  dialog: {
    title: 'Add to ToDo',
    me: 'Assign to me',
    people: 'Assign to',
    date: 'Complete by',
    priority: 'Priority',
    comment: 'Comment',
    add: 'Add',
    added: 'Assigned.',
    already: 'Already in the ToDo list of: {{names}}',
    failed: 'Could not assign this record.',
  },
  priority: { high: 'High', medium: 'Medium', low: 'Low' },
  status: { open: 'Open', closed: 'Closed', cancelled: 'Cancelled' },
  page: {
    title: 'My ToDo',
    menu: 'My ToDo',
    description: 'What is assigned to you, and what you assigned to others.',
    status: 'Status',
    from: 'Assigned by {{name}}',
    to: 'Assigned to {{name}}',
    more: 'Show more',
    failed: 'The ToDo list could not be loaded.',
    retry: 'Try again',
    emptyHint: 'Records assigned with “Assigned to” on their page appear here.',
    empty: {
      open: 'Nothing to do',
      closed: 'Nothing completed yet',
      cancelled: 'Nothing removed',
    },
  },
  errors: {
    ASSIGNEE_NOT_FOUND: 'One of the people is not an enabled user.',
    ASSIGNEE_CANNOT_VIEW:
      'One of the people may not view this record, so it cannot be assigned to them.',
    ONLY_ASSIGNEE_CLOSES: 'Only the assignee can complete this to-do.',
    TODO_NOT_FOUND: 'This ToDo is no longer there.',
    INVALID_CURSOR: 'The list changed; it starts again from the top.',
  },
  templates: {
    contributor: 'Assign To',
    category: 'Assign To',
    recipients:
      'The person the record was assigned to, unless they assigned it to themselves or are disabled',
    businessRule:
      'Who assigned, the record type and number, and the assignment note.',
    languagePolicy:
      "Written in the application's default language for every recipient.",
    variables: {
      type: 'Record type',
      number: 'Record number or code',
      author: 'Who assigned or removed it',
      note: 'The assignment note',
    },
    assigned: {
      name: 'Record assigned to you',
      trigger: 'Someone assigns a record to a person (Assign To)',
    },
    removed: {
      name: 'Assignment removed or completed',
      trigger: 'A ToDo of a record is closed or cancelled',
    },
  },
};
