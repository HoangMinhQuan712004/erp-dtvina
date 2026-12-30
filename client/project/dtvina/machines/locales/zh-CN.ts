/** The words of `client/project/dtvina/machines/`. */
export const machinesZh = {
  dtvMachines: {
    states: {
      running: '运行中',
      repairing: '维修中',
      due: '保养到期',
    },
    broken: '设备故障：{{machine}}',
    heldSteps: '受影响的工序：{{steps}}',
    repair: '维修单 {{number}}',
    since: '故障开始于 {{at}}',
    held: '受影响的工单：{{count}}',
    heldNone: '没有工单受影响。',
    orderDue: '需在 {{day}} 完成',
    orders: {
      active: '进行中',
      approved: '未开始',
      paused: '已暂停',
    },
    dueSince: '保养自 {{day}} 起到期。',
    schedule: '保养计划',
    openRepair: '打开维修单',
    report: {
      button: '报告故障',
      title: '报告设备故障',
      what: '设备出了什么问题？',
      whatMissing: '请说明问题，以便维修。',
      since: '从什么时候开始？',
      ahead: '故障时间不能晚于现在。',
      save: '创建维修单',
      saved: '已报告故障，维修单 {{number}}',
      failed: '未能报告故障，请重试。',
    },
  },
};
