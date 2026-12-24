/** Runs, Stuck, Replace one person and the approval progress with parallel branches (docs/design/luong-duyet-dag.md, batch 3). */
const luotChay = {
  parallel: 'Parallel',
  and: ' and ',
  parallelCount: '{{count}} parallel steps',
  waitingOn: 'Waiting for {{steps}}',
  nobody: 'nobody holds it',
  span: {
    day: '{{count}} d',
    hour: '{{count}} h',
    minute: '{{count}} min',
  },
  column: {
    document: 'Document',
    submitter: 'Submitter',
    where: 'Now at',
    wait: 'Waiting',
    sent: 'Sent',
  },
  search: 'Search by document number or submitter',
  allTypes: 'All types',
  view: {
    label: 'Filter runs',
    waiting: 'Waiting',
    stuck: 'Stuck',
    failed: 'Follow-up errors',
    done: 'Done',
    all: 'All',
  },
  empty: {
    waiting: {
      title: 'No document is waiting for approval',
      description:
        'Documents sent for approval show here until they are decided.',
    },
    stuck: {
      title: 'No run is stuck',
      description:
        'Only documents nobody can approve, or that wait far too long, show here.',
    },
    failed: {
      title: 'No follow-up action has failed',
      description:
        'A follow-up action that failed every attempt shows here to run again.',
    },
    done: {
      title: 'No run has finished yet',
      description: 'Documents approved, returned or cancelled are listed here.',
    },
    all: {
      title: 'No run yet',
      description: 'A run starts when a document is sent for approval.',
    },
  },
  overdue: 'overdue {{span}}',
  stuck: {
    badge: 'Stuck',
    overdue:
      'Step {{step}} is overdue and the step sets nothing to do when overdue.',
    nobody: 'Nobody can take the work of step {{step}} any more.',
    locked: 'Everyone on step {{step}} has a locked account.',
    noUnit: 'Everyone on step {{step}} is no longer in any unit.',
    longWait: 'Step {{step}} has waited far longer than usual.',
    short: {
      overdue: 'overdue',
      nobody: 'nobody can take it',
      locked: 'account locked',
      noUnit: 'no longer in a unit',
      longWait: 'waiting too long',
    },
  },
  hint: {
    label: 'Suggestion',
    shared: '{{count}} of {{of}} stuck documents share one reason:',
    editStep: 'Edit this step',
    pickHolder: 'Choose who holds the role',
    reason: {
      overdue: 'step {{step}} is overdue and sets nothing to do when overdue.',
      nobody: 'nobody can take the work of step {{step}}.',
      locked: 'everyone on step {{step}} has a locked account.',
      noUnit: 'everyone on step {{step}} is no longer in any unit.',
      longWait: 'step {{step}} has waited far longer than usual.',
    },
  },
  detail: {
    type: 'Type',
    submitter: 'Submitter',
    sent: 'Sent',
    ended: '{{status}} at {{when}}.',
    waitingOne: '{{name}} ({{step}})',
    waiting: 'Waiting for {{who}}, {{span}}.',
    parallel: 'The parallel branches run at the same time.',
    stuckAt: 'Stuck {{span}} at step {{step}}:',
    editStep: 'Edit this step',
    pickHolder: 'Choose who holds the role',
    openDocument: 'Open document',
    tab: { path: 'Path', followUps: 'Follow-ups', log: 'History' },
  },
  ai: {
    ask: 'Ask AI',
    prompt: 'Why is document {{number}} stuck, and what do I do to move it on?',
    context: 'Run {{number}}',
  },
  branch: {
    others: '{{count}} other branches: no match',
  },
  card: {
    notTaken: 'Not on the path',
    atSend: 'At sending: {{value}}',
    notYet: 'Not reached',
    skipped: 'Skipped',
    carried: '{{name}} approved earlier',
    approved: '{{name}} approved {{when}}',
    rejected: '{{name}} sent it back',
    waiting: 'Waiting for {{name}}, {{span}}',
    stuck: 'Stuck {{span}}: {{why}}',
  },
  locked: {
    label: 'Suggestion',
    sentence:
      'has a locked account but is still on {{steps}} approval steps and has {{tasks}} tasks waiting.',
    action: 'Replace with someone else',
  },
  replace: {
    open: 'Replace one person',
    title: 'Replace one person',
    description:
      'For someone who leaves or changes job. For a few days away use a delegation.',
    from: 'Leaving',
    to: 'Replaced by',
    clear: 'Clear',
    where: 'Where this person is named',
    noSteps: 'This person is not on any step of any flow.',
    step: '{{type}}, step "{{step}}"',
    tasks: '{{count}} tasks waiting',
    tasksOf: 'of {{name}} in {{types}} types.',
    move: 'Move all {{count}} waiting tasks to {{name}}',
    peersFirst: 'Listed first: people who approve the same types now.',
    theNew: 'the new person',
    note: 'Each changed flow is saved as a new version and noted in its history.',
    cancel: 'Cancel',
    submit: 'Replace in {{steps}} steps, move {{tasks}} tasks',
    done: 'Replaced {{from}} with {{to}}: {{steps}} steps, {{moved}} tasks moved.',
    failed: 'Could not replace. Try again.',
  },
};

export default luotChay;
