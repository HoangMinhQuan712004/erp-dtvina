/** The words of `client/project/dtvina/output/`. */
export const outputZh = {
  dtvOutput: {
    title: '记录产量',
    whole: '记录全部工序',
    count: '将记录 {{value}} 道工序',
    progress: '已完成 {{done}} / {{total}} {{uom}}',
    done: '{{progress}}，已完工',
    qty: '本次完成数量',
    who: '人员或班组',
    from: '开始',
    to: '结束',
    timeOf: '{{name}}时间',
    saved: '产量已记录',
    failed: '产量未能记录，请重试。',
    wrong: {
      left: '该工序只剩 {{left}} 需要完成。',
      before: '上一道工序（{{before}}）只够 {{left}}，请先记录上一道工序。',
      time: '开始时间必须早于结束时间。',
      short: '上次记录刚刚结束，本工序没有足够时间，请修改开始和结束时间。',
    },
    refusals: {
      ACCOUNTING_MFG_JOB_CARD_OVERLAP:
        '该人员或班组在此时间段已有其他工作记录，请更改时间或名称。',
    },
  },
  docs: {
    errors: {
      ACCOUNTING_DTV_OUTPUT_CLOSED: '只能为未开始或进行中的工单记录产量。',
      ACCOUNTING_DTV_OUTPUT_OVERLAP:
        '{{who}} 在 {{from}} 至 {{to}} 已记录于工单 {{order}}，请更改时间或名称。',
      ACCOUNTING_DTV_OUTPUT_LEFT: '工序 {{operation}} 只剩 {{left}} 需要完成。',
      ACCOUNTING_DTV_OUTPUT_BEFORE:
        '工序 {{operation}} 只能再记录 {{left}}：上一道工序 {{before}} 尚未完成更多。',
    },
  },
};
