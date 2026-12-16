/** The Chinese words of `vi-VN.ts`. */
const settingsAttention = {
  unknown: '无法读取各模块的状态，因此不知道哪里需要查看。',
  retry: '重试',
  later: '稍后',
  more_one: '下面还有 {{count}} 项',
  more_other: '下面还有 {{count}} 项',
  calm: '没有需要查看的地方。',
  stuck: {
    label: '工作卡住了',
    unit: {
      noHead_one: '{{count}} 份单据在等待，因为{{unit}}没有负责人',
      noHead_other: '{{count}} 份单据在等待，因为{{unit}}没有负责人',
      noReceiver_one: '{{count}} 份单据在等待，因为{{unit}}没有人可接收',
      noReceiver_other: '{{count}} 份单据在等待，因为{{unit}}没有人可接收',
      approverDisabled_one:
        '{{unit}}有 {{count}} 份单据在等待账号已停用的审批人',
      approverDisabled_other:
        '{{unit}}有 {{count}} 份单据在等待账号已停用的审批人',
    },
    generic: {
      noHead_one: '{{count}} 份单据在等待，因为有单位没有负责人',
      noHead_other: '{{count}} 份单据在等待，因为有单位没有负责人',
      noReceiver_one: '{{count}} 份单据在等待，因为没有人可接收',
      noReceiver_other: '{{count}} 份单据在等待，因为没有人可接收',
      approverDisabled_one: '{{count}} 份单据在等待账号已停用的审批人',
      approverDisabled_other: '{{count}} 份单据在等待账号已停用的审批人',
    },
    effect: {
      noHead: '“单位负责人”这一步没有人接收。设置负责人后，单据才有人处理。',
      noReceiver: '发到该单位的工作没有人接收。添加接收人或更改发送位置。',
      approverDisabled:
        '审批人账号已停用，单据停在原处。请更换审批人或委托他人。',
    },
    others_one: '另有 {{count}} 个单位也卡住了。',
    others_other: '另有 {{count}} 个单位也卡住了。',
    button: { setHead: '设置负责人', open: '打开单位' },
  },
  company: {
    label: '缺少信息',
    taxId: '税号',
    address: '地址',
    missingBoth: '缺少税号和地址',
    missing: { taxId: '缺少税号', address: '缺少地址' },
    titleBoth: '还没有税号和地址',
    title: { taxId: '还没有税号', address: '还没有地址' },
    effect: '缺少这些信息，销售发票无法开具，增值税申报表也无法编制。',
    effectPlain: '缺少此信息时，打印单据的抬头不完整。',
    button: '填写',
  },
  fresh: {
    label: '从这里开始',
    title: '填写公司的真实名称、税号和地址',
    effect: '这些信息会印在每张发票、收付款凭证和税务申报表上。',
    effectPlain: '这三项会印在每张单据的抬头。',
  },
  noUnit: {
    say_one: '{{count}} 人没有分配到任何单位',
    say_other: '{{count}} 人没有分配到任何单位',
    button: '分配单位',
  },
  invitations: {
    say_one: '{{count}} 个邀请已过期，无人接受',
    say_other: '{{count}} 个邀请已过期，无人接受',
    button: '重新发送',
  },
  push: {
    say_one: '{{count}} 人没有在任何设备上开启推送通知',
    say_other: '{{count}} 人没有在任何设备上开启推送通知',
    label: '建议先做',
    button: '发送提醒',
    view: '查看渠道',
  },
  noUnits: { say: '还没有任何部门', button: '添加部门' },
  noRoles: { say: '还没有任何岗位角色', button: '创建角色' },
  onlyYou: { say: '目前只有你', button: '添加人员' },
};

export const companyPage = {
  complete: '信息足以打印单据和编制税务申报表。',
  fill: { taxId: '填写税号', address: '填写地址' },
  tabs: { info: '信息', log: '日志' },
  printedWith: '单据使用抬头 {{name}} 打印',
  noLetterHead: '单据按上方的公司信息打印',
  bar: {
    edited: '已修改 {{name}}',
    editedMany: '已修改 {{count}} 项',
    follows: '右侧页眉已随之更新',
    failed: '未能保存：{{count}} 项需修改',
  },
  numbers: {
    numberFormat: '数字格式',
    currencyPrecision: '金额小数位',
    floatPrecision: '数量、单价小数位',
    roundingMethod: '舍入方式',
    useNumberFormatFromCurrency: '跟随币种的格式',
    follow: '跟随格式',
    on: '开',
    off: '关',
  },
  changeLetterHead: '在打印中更改抬头',
  log: {
    fill: '填写',
    edit: '修改',
    clear: '清空',
    time: '时间',
    actor: '操作人',
    change: '变更',
    system: '系统',
    empty: '还没有任何修改',
    emptyHint: '每次保存公司信息都会显示在这里，包括操作人以及修改前后的值。',
    more: '显示更多',
  },
};

export default settingsAttention;
