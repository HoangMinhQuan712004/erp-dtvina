/** 会计凭证通用框架的中文文案（docs/design/accounting-ui.md，“Làm lại 2”）。 */

import type { DocMessages } from './en-US.js';

export const messages: DocMessages = {
  required: '必填',
  shortcuts: {
    title: '快捷键',
    tab: 'Tab 到下一格，Shift Tab 回上一格',
    addRow: '在最后一格按 Tab 新增一行',
    enter: '在数字格按 Enter 跳到下一格',
    expand: 'Ctrl Enter 展开或收起该行',
    duplicate: 'Ctrl D 复制该行',
    remove: 'Alt Delete 删除该行',
    save: 'Ctrl S 保存',
  },
  leave: {
    title: '此凭证还有 {{count}} 处未保存',
    saveAndClose: '保存草稿并关闭',
    discard: '放弃修改',
    stay: '留在此处',
  },
  lines: {
    add: '添加一行',
    addHint: '在最后一格按 Tab 也会新增一行',
    expand: '展开行详情',
    collapse: '收起',
    duplicate: '复制该行',
    remove: '删除该行',
    removed: '已删除该行',
    undo: '撤销',
    index: '#',
    count: '{{count}} 行',
  },
  balance: {
    debit: '借方合计',
    credit: '贷方合计',
    difference: '差额',
    balanced: '平衡',
    both: '借方和贷方',
    debitOver: '借方大于贷方。',
    creditOver: '贷方大于借方。',
    mustBalance: '平衡后才能记账。',
    add: '添加平衡行 {{amount}}',
  },
  totals: {
    discount: '额外折扣',
    words: '大写：{{words}}',
  },
  bar: {
    edited_one: '已改 {{count}} 处，未保存',
    edited_other: '已改 {{count}} 处，未保存',
    errors_one: '保存前还有 {{count}} 处需要修改',
    errors_other: '保存前还有 {{count}} 处需要修改',
    discard: '放弃修改',
    saving: '正在保存…',
    more: '其他保存方式',
    goToTotal: '跳到合计',
  },
  errors: {
    title_one: '未能保存，有 {{count}} 处需要修改',
    title_other: '未能保存，有 {{count}} 处需要修改',
  },
  fold: {
    open: '展开{{title}}',
    close: '收起{{title}}',
  },
  view: {
    cancelledTitle: '已作废',
  },
  lock: {
    edit: '修改记账日期和时间',
    relock: '恢复为今天',
    time: '记账时间',
  },
  dialog: {
    cancel: '取消',
    close: '关闭',
  },
};
