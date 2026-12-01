/** 提交队列(Frappe 的 Submission Queue)的文字:单据锁定、横幅、列表、详情和即时通知;见 `vi-VN.ts`。 */

export const lockedError = '该单据已被锁定并排队等待处理，请稍后再试。';

export const approvalSubmit = {
  queuedAlready: '该单据已排队等待{{action}}。',
  track: '查看进度',
};

export const page = {
  tab: '提交队列',
  intro:
    '超过 100 行的单据，其提交和取消在后台运行。每个请求显示状态，失败时显示错误。',
  title: '排队请求',
  filterType: '单据类型',
  filterNumber: '单据编号',
  filterStatus: '状态',
  anyType: '所有类型',
  anyStatus: '所有状态',
  clear: '清除筛选',
  numberPlaceholder: '编号开头为…',
  columns: {
    number: '单据',
    type: '类型',
    action: '操作',
    status: '状态',
    by: '操作人',
    created: '排队时间',
    ended: '结束时间',
  },
  actions: { submit: '提交', cancel: '取消' },
  status: { queued: '排队中', finished: '已完成', failed: '失败' },
  empty: '队列中没有请求。',
  emptyFiltered: '没有符合筛选条件的请求。',
  loadFailed: '无法加载请求。',
  more: '显示更多',
  open: '打开单据',
  error: '错误',
  noError: '无错误。',
  endedNone: '尚未结束',
  lockedNow: '该单据被此请求锁定。',
  unlockedAt: '已于 {{date}} 手动解锁。',
  unlock: '解锁单据',
  unlockTitle: '解锁单据?',
  unlockBody:
    '确定要继续吗?这样做可能会解锁该单据其他正在排队的提交(如果有),并可能导致不理想的情况。',
  unlockConfirm: '解锁',
  unlockDone: '单据已解锁。',
  unlockNothing: '该请求已结束，没有可解锁的内容。',
  unlockFailed: '无法解锁单据。',
  back: '返回请求列表',
};

export const banner = {
  previous: '上一次提交',
  all: '所有提交',
};

export const live = {
  finished: {
    title: '{{action}}完成',
    body: '{{type}} {{number}}:{{action}}已成功完成。',
  },
  failed: {
    title: '{{action}}失败',
    body: '{{type}} {{number}}:{{action}}失败。打开请求查看原因。',
  },
  view: '查看',
  actions: { submit: '提交', cancel: '取消' },
};

export const lock = {
  unlock: '强制解锁',
  unlocked: '单据已解锁。',
  unlockFailed: '无法解锁单据。',
};
