/** Copy of the redone Users screen (storage/ui-workflow/vong-3/cai-dat-5-man-v2/brief-dung.md, wave 4). */
export const usersRedo = {
  peopleField: {
    label: 'People {{count}}',
    add: 'Add people or paste a list of emails',
    remove: 'Remove {{name}}',
    searchPlaceholder: 'Search by name or email, or paste several emails',
    searching: 'Searching…',
    noMatch: 'Nobody matches.',
    failed: 'Could not search. Try again in a moment.',
    pastedAdded: 'Added {{count}} people from the pasted list.',
    pastedSkipped:
      'Added {{added}} people. {{count}} lines could not be used: {{lines}}.',
  },
  lock: {
    title: 'Lock the account of {{name}}?',
    description:
      'They can no longer sign in. History and documents stay as they are; you can unlock them again.',
    checking: 'Looking at the documents waiting for this person…',
    previewFailed:
      'Could not look at the documents waiting for approval. The lock still works, but where they go is not known yet.',
    sessions: 'Signs them out of {{count}} devices at once.',
    noSessions: 'No device is signed in.',
    noApprovals: 'No document is waiting for {{name}} to approve.',
    toDelegate:
      '{{count}} documents waiting for {{name}} to approve move to {{to}}, their delegate.',
    toHead:
      '{{count}} documents waiting for {{name}} to approve move to {{to}}, the head of their main unit.',
    toNobody:
      '{{count}} documents waiting for {{name}} have nobody to take them, so they stay where they are. Delegate or set a unit head first to move them.',
    samples: 'Latest: {{numbers}}.',
    work: '{{count}} work items assigned to {{name}} go back to the queue of {{units}}.',
    anyUnit: 'the unit that gave them',
    confirm: 'Lock account',
    done: 'Locked {{name}}.',
    doneMoved: 'Locked {{name}}. {{count}} documents moved to other people.',
    doneKept:
      ' {{count}} documents have nobody to take them and still wait for {{name}}.',
    bulkNote:
      'Documents waiting for them go to their delegate, else the head of their main unit; with nobody, they stay.',
  },
  hint: {
    eyebrow: 'Do this first',
    noUnitTitle: '{{count}} people are in no unit',
    noUnitBody:
      'Documents they make cannot pass the "Unit head" step, and they get no unit work. {{names}}.',
    noUnitShort: '{{count}} people have no unit',
    noUnitActionShort: 'Place in unit',
    noUnitAction: 'Put {{count}} people in a unit',
    later: 'Later',
    noUnitActionFirst: 'Put the first {{count}} people in a unit',
    leftOut:
      'This dialog opens only the first {{count}} people. {{rest}} more are in no unit; when done, press the hint again to place the next ones.',
    namesOne: '{{a}}',
    namesTwo: '{{a}} and {{b}}',
    namesMore: '{{a}}, {{b}} and {{count}} others',
  },
  tabs: {
    label: 'Users and invitations',
    users: 'Users',
    invitations: 'Invitations',
  },
  expired: {
    title: '{{count}} invitations expired unanswered',
    body: '{{emails}}. Resending makes a new link valid 7 more days; the old link stops working.',
    action: 'Resend all {{count}}',
    namesOne: '{{a}}',
    namesTwo: '{{a}} and {{b}}',
    namesMore: '{{a}}, {{b}} and {{count}} more',
    done: 'Resent {{count}} invitations.',
    donePartly: 'Resent {{sent}} invitations; {{failed}} could not be sent.',
  },
  account: {
    loginTitle: 'Password and sign-in',
    password: 'Password',
    passwordHint: 'Set a new password or send a link for the person to set it.',
    passwordChangedToday: 'Changed today',
    passwordChangedDays_one: 'Changed {{count}} day ago',
    passwordChangedDays_other: 'Changed {{count}} days ago',
    passwordNeverRecorded: 'No change recorded',
    open: 'Account is open',
    openHint: 'Can sign in as usual.',
    locked: 'Account is locked',
    lockedHint: 'Locked since {{date}}; cannot sign in.',
    lock: 'Lock account',
  },
};
