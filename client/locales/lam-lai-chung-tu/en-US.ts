/** The words of docs/design/lam-lai-chung-tu.md. */
export const chungTu = {
  print: {
    search: 'Search templates by name or document type',
    viewLabel: 'Templates',
    state: { builtin: 'Standard', custom: 'Own' },
    views: {
      all: 'All ({{count}})',
      custom: 'Own ({{count}})',
      builtin: 'Standard ({{count}})',
      customHint: 'Templates the company uploaded',
      builtinHint: 'Shipped with the software and updated with it',
    },
    upload: {
      step: 'Print for',
      originalTitle:
        'No Word file yet? Download the original template of {{target}}, edit it, then upload it.',
      original: 'Download original',
      originalNone:
        'This type has no original to download. Pick another type to get one.',
      tags: 'See the data tags you can use',
      logo: 'For a logo, paste the picture into the Word file. For sales and purchase invoices only, the company letterhead picture is placed on the print where the template has a placeholder picture {d.letterHeadImage}.',
      done: 'Template {{name}} saved.',
      tryNow: 'Try printing now',
      later: 'Later',
    },
    note: { releaseUpdate: 'Updated to the file of the new release' },
  },
  process: {
    tab: 'By document type',
    search: 'Find a document type',
    whoApproves: 'Who approves',
    noneYet: 'This type has no approval step: documents are confirmed at once.',
    tryOrder:
      'Flows are tried from the top; the default flow is used when none matches.',
    addStep: 'Add approval step',
    conditionalHint:
      'Use it when each kind of document should take a different flow (for example an invoice over 100 million also goes to the director). Flows are tried from the top; the default flow is used when none matches.',
    addConditional: 'Add flow by condition',
    backToList: 'Back to the document types',
    waiting: 'Documents waiting for approval ({{count}})',
    waitingNone: 'No document is waiting for approval.',
    seeAll: 'See all',
    stepN: 'Step {{index}} ({{title}})',
    onlyWhen: 'only when {{when}}',
    step: {
      routeTitle: 'Add approval step',
      title: 'Add an approval step for {{type}}',
      description: 'The new step goes in the default flow of this type.',
      q1: 'Who approves?',
      who: {
        user: 'One named person',
        head: 'Head of the preparer’s unit',
        role: 'People holding a role',
        other:
          'Other (deputy, by a field of the document, chain of unit heads…)',
      },
      headLevel: 'How many levels up',
      headLevelHint: '1 is the document’s unit, 2 is the unit above it.',
      q2: 'When is approval needed?',
      always: 'Every {{type}}',
      onlyWhen: 'Only when…',
      q3: 'What is this step called?',
      defaultTitle: 'Approval step {{index}}',
      after: 'Which step does it follow?',
      sentenceAlways: 'Every {{type}} needs approval from {{who}}.',
      sentenceWhen: '{{type}} when {{when}} needs approval from {{who}}.',
      noValue: 'No value chosen.',
      needCondition: 'Set a condition for this step, or choose "Every" above.',
      fixMarked: 'Some answers are missing, see the fields marked in red.',
      waitingNote:
        '{{count}} {{type}} are waiting for approval: they keep the old flow; documents sent for approval after saving follow the new one.',
      multi: 'Several approvers on one step',
      multiHint:
        'Only for a step several people approve together. A step with one approver can stay as it is.',
      save: 'Save approval step',
      commonFields: 'Often used',
      allFields: 'All fields',
      saved: 'Approval step added.',
    },
  },
  numbering: {
    seriesCount: '{{count}} patterns',
    kindFilter: 'Kind',
    replace: 'Change pattern',
    replaceTitle: 'Change the number pattern',
    replaceNoteTitle: 'Replaces {{pattern}}',
    replaceNote:
      'Numbers already issued stay as they are. On save the old pattern is turned off and new numbers follow the new one, under the same conditions. If the new pattern is refused the old one keeps working.',
  },
  printTitles: {
    tags: 'Data tags',
    log: 'Print log',
  },
  excelRecords: { none: 'This import wrote no records.' },
  company: {
    sample: 'Example: the amount 1234567.891 is shown as {{sample}}.',
  },
  excelLimits: {
    action: 'Import limit',
    title: 'Excel import limit',
    description: 'The most rows one import takes and how long files are kept.',
    maxRows: 'Most rows per import',
    hint: 'From 1 to 50,000. Default 5,000.',
    invalid: 'Enter a whole number from 1 to 50,000.',
    files:
      'Uploaded and exported files are kept {{days}} days, then removed from the server. The history rows stay.',
    save: 'Save',
    saved: 'Import limit saved',
  },
};
