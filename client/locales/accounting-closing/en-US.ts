/** English copy of the period closing voucher on the shared document frame (U11-B10). */

export const messages = {
  title: 'Period closing',
  new: 'New closing voucher',
  newTitle: 'New period closing voucher',
  created: 'Voucher {{number}} created',
  createFailed: 'The closing voucher was not created.',
  infoTab: 'Details',
  save: 'Save draft',
  saveApprove: 'Save and approve',
  period: 'Closing period',
  periodRange: 'From {{from}} to {{to}}',
  pickYearFirst: 'Choose the fiscal year first',
  defaultsFailed:
    'The first and last day of the period could not be read. Enter the two dates.',
  entriesDraft:
    'No entries yet. Once confirmed, the voucher writes the closing entries day by day; the progress shows on the Information tab.',
  cancelNote:
    'Cancelling posts reversing entries for the closing lines and deletes the closing balances of the period. A later voucher of the same year must be cancelled first.',
  progress: {
    title: 'Posting progress',
    count: '{{done}} of {{total}} days',
    barLabel: '{{done}} of {{total}} days computed',
    running: 'Running',
    completed: 'Done',
    failed: 'Some days failed',
    waiting: 'Waiting to run',
    noJob: 'The voucher has no closing job yet.',
    loadFailed: 'The progress could not be read.',
    retry: 'Read again',
    resume: 'Resume',
    resumed: 'The failed days were queued to run again.',
    nothingToResume: 'No day needs to be resumed.',
    resumeFailed: 'The job could not be resumed.',
    days: 'Each day',
    showDays: 'Show {{count}} days',
    hideDays: 'Hide the days',
    onlyProblems: 'Only the days not done',
    attempts: 'tried {{count}} times',
    reportType: {
      profitAndLoss: 'Profit and loss',
      balanceSheet: 'Balance sheet',
    },
    dayStatus: {
      queued: 'Queued',
      running: 'Running',
      paused: 'Paused',
      completed: 'Done',
      cancelled: 'Cancelled',
    },
    opening: 'Opening balances',
    normal: 'In the period',
    errorTitle: 'The closing job failed',
    errorHelp:
      'The days already computed are kept. Press "Resume" to run the failed days again, or cancel the voucher and make a new one.',
  },
};
