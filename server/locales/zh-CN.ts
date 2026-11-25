import type { AppServerResource } from './en-US.js';

const zhCN: AppServerResource = {
  approval: {
    flows: {
      defaultTitle: '默认流程',
    },
    notices: {
      onBehalfOf: '（由 {{from}} 委托）',
      assigned: {
        title: '待审批：{{type}} {{number}}',
        body: '{{submitter}} 提交了 {{type}} {{number}}，请您审批。',
      },
      forwarded: {
        title: '待审批：{{type}} {{number}}',
        body: '{{submitter}} 的 {{type}} {{number}} 已转给您审批。',
      },
      consulted: {
        title: '征求意见：{{type}} {{number}}',
        body: '{{actor}} 就 {{submitter}} 的 {{type}} {{number}} 征求您的意见。',
      },
      reminder: {
        title: '审批提醒：{{type}} {{number}}',
        body: '{{submitter}} 的 {{type}} {{number}} 仍在等待您审批。',
      },
      returned: {
        title: '已退回：{{type}} {{number}}',
        body: '{{type}} {{number}} 已退回给您，请打开查看原因。',
      },
      approved: {
        title: '已审批通过：{{type}} {{number}}',
        body: '{{type}} {{number}} 已审批通过。',
      },
      delegation: {
        title: '您收到审批委托',
        body: '从 {{start}} 到 {{end}}，{{from}} 的审批交由您处理。',
      },
    },
  },
  assignment: {
    notices: {
      due: '截止 {{due}}。',
      queued: {
        title: '待分派：由 {{number}} 创建{{target}}',
        body: '由{{source}} {{number}} 创建{{target}}的工作在{{unit}}的队列中等待分派。',
      },
      assigned: {
        title: '分派给你：由 {{number}} 创建{{target}}',
        body: '你被分派由{{source}} {{number}} 创建{{target}}（{{unit}}）。',
      },
      returned: {
        title: '工作被退回：由 {{number}} 创建{{target}}',
        body: '{{actor}} 退回了由{{source}} {{number}} 创建{{target}}的工作，打开查看原因。',
      },
      takenBack: {
        title: '工作被收回：由 {{number}} 创建{{target}}',
        body: '{{actor}} 收回了由{{source}} {{number}} 创建{{target}}的工作。',
      },
      cancelled: {
        title: '工作已取消：由 {{number}} 创建{{target}}',
        body: '{{source}} {{number}} 已取消或关闭，不再需要创建{{target}}。',
      },
      dispatchOverdue: {
        title: '仍待分派：由 {{number}} 创建{{target}}',
        body: '由{{source}} {{number}} 创建{{target}}的工作在{{unit}}的队列中已超过分派期限。',
      },
      workOverdue: {
        title: '已逾期：由 {{number}} 创建{{target}}',
        body: '由{{source}} {{number}} 创建{{target}}的工作已逾期。',
      },
      escalated: {
        title: '{{unit}}的逾期工作：由 {{number}} 创建{{target}}',
        body: '{{unit}}中由{{source}} {{number}} 创建{{target}}的工作在提醒后仍未完成。',
      },
    },
  },
  recordComments: {
    notices: {
      mention: {
        title: '{{author}} 提到了您：{{type}} {{number}}',
        body: '{{author}} 在 {{type}} {{number}} 的评论中提到了您。',
      },
    },
  },
  excel: {
    values: { yes: '是', no: '否' },
    status: {
      draft: '草稿',
      review: '审批中',
      returned: '已退回',
      approved: '已批准',
      active: '执行中',
      paused: '已暂停',
      completed: '已完成',
      closed: '已关闭',
      cancelled: '已取消',
    },
    columns: {
      code: '编码',
      referenceNo: '参考号',
      number: '单据编号',
      unitId: '部门编码',
    },
    guide: {
      catalog: '目录中记录的编码',
      choice: '可选值：{{values}}',
      code: '主键：已有编码则更新，新编码则新增，留空由系统分配编码',
      reference: '主键，必填：参考号相同的行合并为一张单据',
      required: '必填',
      optional: '选填，留空则保留原值',
      unit: '部门编码，须为您所在的部门',
      user: '用户名或邮箱',
      boolean: '{{yes}} 或 {{no}}',
      date: '日期，dd/mm/yyyy',
      datetime: '日期时间，dd/mm/yyyy hh:mm',
      integer: '整数',
      decimal: '数字',
      text: '文本，最多 {{max}} 个字符',
      textFree: '文本',
    },
    templateSuffix: '模板',
    errorSheet: '未导入的行',
    errorColumn: '未导入原因',
    problems: {
      MISSING_KEY: '缺少{{column}}',
      DUPLICATE_IN_FILE: '编码在文件中重复',
      DUPLICATE_KEY: '多条记录使用此主键',
      KEY_NOT_VISIBLE: '此主键已存在于您无权查看的记录',
      NOT_UPDATABLE: '您无权修改此记录',
      NOT_EDITABLE: '单据已不是草稿或已退回状态（{{value}}）',
      CREATE_DENIED: '您无权新增此类记录',
      REQUIRED: '缺少{{column}}',
      INVALID: '{{column}}：“{{value}}”无效',
      NOT_A_NUMBER: '{{column}}：“{{value}}”不是数字',
      NOT_A_WHOLE_NUMBER: '{{column}}：“{{value}}”不是整数',
      NOT_A_DATE: '{{column}}：“{{value}}”不是日期（dd/mm/yyyy）',
      NOT_A_DATETIME: '{{column}}：“{{value}}”不是日期时间',
      NOT_YES_NO: '{{column}}：“{{value}}”不是“是”或“否”',
      TOO_LONG: '{{column}}过长',
      REF_NOT_FOUND: '{{column}}：“{{value}}”不存在',
      UNIT_NOT_ALLOWED: '{{column}}：“{{value}}”不是您所在的部门',
      LINE_FAILED: '此单据的另一行有错误',
      CHANGED_SINCE_PREVIEW: '预览后记录已被他人修改',
      REJECTED: '被拒绝：{{value}}',
    },
    notices: {
      exportReady: {
        title: '导出完成：{{type}}',
        body: '{{type}} 的 {{rows}} 行导出文件已可下载。',
      },
      exportFailed: {
        title: '导出失败：{{type}}',
        body: '{{type}} 的导出因错误停止。打开查看原因。',
      },
      importDone: {
        title: '第 {{seq}} 次导入完成：{{type}}',
        body: '新增 {{created}}，更新 {{updated}}，未导入 {{failed}}。',
      },
      importFailed: {
        title: '第 {{seq}} 次导入失败：{{type}}',
        body: '{{type}} 的导入因错误停止。打开查看原因。',
      },
      undoDone: {
        title: '已撤销第 {{seq}} 次导入：{{type}}',
        body: '已撤销 {{undone}} 条记录，{{skipped}} 条保持不变。',
      },
    },
  },
  notificationSettings: {
    test: {
      prefix: '[测试]',
      channelTitle: '{{channel}} 渠道的测试消息',
      channelBody: '能看到这条消息，说明 {{channel}} 渠道正常。',
    },
    channels: { inbox: '收件箱', push: '推送', email: '邮件' },
  },
};

export default zhCN;
