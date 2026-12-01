/** The submission queue's words (Frappe's Submission Queue): the lock, the banner, the list and detail, and the live notice; see `vi-VN.ts`. */

export const lockedError =
  'This document is currently locked and queued for execution. Please try again after some time.';

/** `approval.submit` additions: the click that finds a request already waiting, and the link that follows it. */
export const approvalSubmit = {
  queuedAlready: 'This document has already been queued for {{action}}.',
  track: 'Track progress',
};

/** `accounting.submissionQueue`. */
export const page = {
  tab: 'Queued submissions',
  intro:
    'Submits and cancels that run in the background, for documents of more than 100 lines. Each request shows its state and, for a failure, the error.',
  title: 'Request',
  filterType: 'Document type',
  filterNumber: 'Document number',
  filterStatus: 'Status',
  anyType: 'All types',
  anyStatus: 'All states',
  clear: 'Clear filters',
  numberPlaceholder: 'Number starts with…',
  columns: {
    number: 'Document',
    type: 'Type',
    action: 'Action',
    status: 'Status',
    by: 'Asked by',
    created: 'Queued at',
    ended: 'Ended at',
  },
  actions: { submit: 'Submit', cancel: 'Cancel' },
  status: { queued: 'Queued', finished: 'Finished', failed: 'Failed' },
  empty: 'No request in the queue.',
  emptyFiltered: 'No request matches these filters.',
  loadFailed: 'The requests could not be loaded.',
  more: 'Show more',
  open: 'Open the document',
  error: 'Error',
  noError: 'No error.',
  endedNone: 'Not ended yet',
  lockedNow: 'The document is locked by this request.',
  unlockedAt: 'Unlocked by hand at {{date}}.',
  unlock: 'Unlock the document',
  unlockTitle: 'Unlock the document?',
  unlockBody:
    'Are you sure you want to go ahead with this action? Doing this could unlock other submissions of this document which are in queue (if present) and could lead to non-ideal conditions.',
  unlockConfirm: 'Unlock',
  unlockDone: 'Document unlocked.',
  unlockNothing: 'The request has ended, so there is nothing to unlock.',
  unlockFailed: 'The document could not be unlocked.',
  back: 'Back to the requests',
};

/** The strip on the top of a document whose latest request has not finished (`show_submission_queue_banner`). */
export const banner = {
  previous: 'Previous submission',
  all: 'All submissions',
};

/** The notice that appears at once when a request ends within a minute (`notify`). */
export const live = {
  finished: {
    title: '{{action}} done',
    body: '{{type}} {{number}}: {{action}} completed successfully.',
  },
  failed: {
    title: '{{action}} failed',
    body: '{{type}} {{number}}: {{action}} failed. Open the request to see why.',
  },
  view: 'View',
  actions: { submit: 'Submit', cancel: 'Cancel' },
};

/** The refusal of a locked document offers the unlock after thirty minutes. */
export const lock = {
  unlock: 'Force unlock',
  unlocked: 'Document unlocked.',
  unlockFailed: 'The document could not be unlocked.',
};
