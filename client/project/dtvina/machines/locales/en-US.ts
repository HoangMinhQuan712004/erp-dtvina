/** The words of `client/project/dtvina/machines/`. */
export const machinesEn = {
  dtvMachines: {
    states: {
      running: 'Running',
      repairing: 'Under repair',
      due: 'Maintenance due',
    },
    broken: 'Machine broken: {{machine}}',
    heldSteps: 'Operations affected: {{steps}}',
    repair: 'Repair {{number}}',
    since: 'Broken since {{at}}',
    held: 'Work orders affected: {{count}}',
    heldNone: 'No work order is affected.',
    orderDue: 'Due {{day}}',
    orders: {
      active: 'In progress',
      approved: 'Not started',
      paused: 'Paused',
    },
    dueSince: 'Maintenance due since {{day}}.',
    schedule: 'Maintenance schedule',
    openRepair: 'Open repair',
    report: {
      button: 'Report breakdown',
      title: 'Report a broken machine',
      what: 'What is wrong with it?',
      whatMissing: 'Say what is wrong so that it can be repaired.',
      since: 'Broken since when?',
      ahead: 'The time of the breakdown cannot be in the future.',
      save: 'Create repair',
      saved: 'Breakdown reported, repair {{number}}',
      failed: 'The breakdown could not be reported. Try again.',
    },
  },
};
