// Regenerates client/locales/agents-vi-plugin.ts: the agents plugin's own vi-VN with the owner's kept words applied
// (agent, runner, Skill, API key: never translated, no plural; .agents/rules/i18n-vi.md) and the machine translation's wrong
// senses fixed ("runner" came out as "vận động viên chạy bộ", "Á hậu", "Trình chạy", "môi trường chạy"; "model" as "mẫu" or
// "người mẫu"). Only strings that change are written. After a plugin upgrade run:
//   node scripts/i18n/agents-vi-words.mjs && npx prettier --write client/locales/agents-vi-plugin.ts
// then read the "LEFT" list this prints (words that still look wrong) and extend RULES or MANUAL below.
// `client/locales/agents-vi.ts` (hand-written, wins) and `agentsExtra` of plugins-vi.ts are merged over this file in vi-VN.ts.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const root = new URL('../../', import.meta.url).pathname;
const plugin = (
  await import(
    pathToFileURL(
      `${root}node_modules/@nocobase/app-plugin-agents/dist/client/locales/vi-VN.js`,
    ).href
  )
).default;

/** Word swaps, applied in order to every value. */
const RULES = [
  [/vận động viên chạy bộ/gu, 'runner'],
  [/vận động viên/gu, 'runner'],
  [/Á hậu|Á quân/gu, 'Runner'],
  [/Máy thực thi|máy thực thi/gu, 'Runner'],
  [/Nhân vật chạy|nhân vật chạy/gu, 'runner'],
  [/Trình chạy/gu, 'Runner'],
  [/Môi trường (?:chạy|thực thi)/gu, 'Runner'],
  [/môi trường (?:chạy|thực thi)/gu, 'runner'],
  [/Thời gian chạy/gu, 'Runner'],
  [/thời gian chạy/gu, 'runner'],
  [/Runtimes/gu, 'Runner'],
  [/Lead Agents?/gu, 'Agent điều phối'],
  [/Agents/gu, 'Agent'],
  [/Tác nhân|Tác tử|Đại lý|Đặc vụ/gu, 'Agent'],
  [/tác nhân|tác tử|đại lý|đặc vụ/gu, 'agent'],
  [/Kỹ năng|kỹ năng/gu, 'Skill'],
  [/Phím API|phím API/gu, 'API key'],
  [/người mẫu/gu, 'mô hình'],
  [/(dịch vụ|Dịch vụ)(?: kiểu)? mẫu/gu, '$1 mô hình'],
  [/Giá mẫu/gu, 'Giá mô hình'],
  [/giá mẫu/gu, 'giá mô hình'],
  [/ID mẫu/gu, 'ID mô hình'],
  [/mẫu máy/gu, 'mô hình'],
  [/Mẫu không có sẵn/gu, 'Mô hình không có sẵn'],
  [/các mẫu/gu, 'các mô hình'],
  [/Các mẫu/gu, 'Các mô hình'],
  [/Mã thông báo|mã thông báo/gu, 'token'],
  [/Công cụ mã hóa/gu, 'Công cụ lập trình'],
  [/công cụ mã hóa/gu, 'công cụ lập trình'],
  [/cam kết/gu, 'commit'],
  [/không tìm thấy chạy/gu, 'không tìm thấy lượt chạy'],
];

/** Strings the swaps cannot fix: the sense of the English is not the sense of the machine's Vietnamese. */
const MANUAL = {
  // The agent picker: the tag beside a name must be short, or it pushes the name out of the row.
  'chat.agents.personal': 'Cá nhân',
  'chat.agents.personalOnly': 'Cá nhân',
  'chat.agents.none': 'Chọn agent',
  'chat.agents.placeholder': 'Chọn agent',
  'chat.agents.hint':
    'Chọn agent để trò chuyện. Agent chạy trên runner thường nhận việc sau vài giây.',
  'chat.agents.chatHint':
    'Chọn agent để trò chuyện. Agent chạy trên runner thường nhận việc sau vài giây.',
  'chat.agents.mixedHint':
    'Chọn mô hình trực tuyến hoặc agent chạy trên runner.',
  'chat.agents.modelHint': 'Chọn mô hình trực tuyến để trò chuyện.',
  'chat.agents.chooseFor': 'Trò chuyện với',
  'chat.agents.startWith': 'Cuộc trò chuyện mới với',
  'chat.agents.field': 'Agent: {{name}}',
  'chat.agents.runnerAgents': 'Agent',
  'chat.agents.models': 'Mô hình',
  'chat.agents.modelSwitch':
    'Mô hình: {{name}} ({{service}}); chọn mô hình hoặc agent',
  'chat.agents.modelOnlySwitch':
    'Mô hình: {{name}} ({{service}}); chọn mô hình',
  'chat.agents.switch': 'Agent: {{name}}; chọn agent khác',
  'chat.agents.unknown': 'Agent không rõ',
  'chat.availability.noRunner': 'Chưa có runner trực tuyến',
  'chat.availability.othersPersonal':
    'Chỉ có trên runner cá nhân của người khác',
  'chat.availability.agentArchived': 'Chưa bật',
  'chat.availability.modelUnavailable': 'Mô hình chưa dùng được',
  'chat.offline.noRunner': 'Hiện chưa có runner nào trực tuyến cho {{name}}',
  'chat.steps.waiting': 'Đang chờ runner nhận việc…',
  // runner
  'agents.where.personalOnly': 'Chỉ runner cá nhân',
  'agents.where.both': 'Nhóm {{team}}, cá nhân {{personal}}',
  'agents.enable.reportedBy_one':
    '{{count}} runner trực tuyến báo cáo: {{names}}.',
  'agents.enable.reportedBy_other':
    '{{count}} runner trực tuyến báo cáo: {{names}}.',
  'agents.fromRunners': 'Agent từ runner',
  'agents.columns.effort': 'Mức suy luận',
  'agents.columns.where': 'Chạy ở đâu',
  'agents.columns.goodAt': 'Thế mạnh',
  'agents.display.search': 'Tìm mô hình hoặc nhà cung cấp',
  'agentTypes.runner': 'Runner',
  'agentTypes.question': 'Loại agent nào?',
  'runtimes.columns.version': 'Phiên bản',
  'runtimes.detail.general': 'Chung',
  'runtimes.detail.version': 'Phiên bản {{version}}',
  'runtimes.upgrade.title': 'Có bản runner mới hơn cho {{name}}',
  'runtimes.lastSeen': 'Hoạt động lần cuối {{time}}',
  'runtimes.columns.lastSeen': 'Hoạt động lần cuối',
  'runtimes.toolTable.limit': 'Cùng lúc',
  'runtimes.trust.team': 'Dùng chung',
  'runtimes.trust.ownerOnly': 'Cá nhân',
  'runtimes.trust.label': 'Dùng cho ai',
  'runtimes.quota.runColumns.issue': 'Việc / cuộc trò chuyện',
  'runtimes.activity.low_disk': 'Sắp hết ổ đĩa {{active}}/{{slots}}',
  'runtimes.workspaces.oldRunner': 'Runner này chưa cung cấp lý do chẩn đoán',
  'runWait.reasons.noSharedRunner':
    'Chỉ có runner cá nhân của người khác đang trực tuyến',
  'runWait.reasons.runnersBusy': 'Các runner phù hợp đều đang bận',
  'runWait.reasons.toolSlotsFull':
    'Hết lượt chạy {{tool}} ({{used}}/{{limit}})',
  'runWait.reasons.concurrencyFull':
    'Đã đủ số lượt chạy cùng lúc ({{active}}/{{limit}})',
  'runWait.reasons.sameWorkActive':
    'Chờ lượt chạy trước của cùng việc này xong',
  'runWait.reasons.next': 'Chờ runner trống',
  'runWait.reasons.delayed': 'Hẹn chạy lúc {{until}}',
  'runWait.reasons.agentArchived': 'Agent đã lưu trữ',
  'runWait.reasons.unknown': 'Chưa xác định được runner nào đủ điều kiện',
  'runWait.capacity':
    'Đang dùng {{used}}/{{limit}} lượt ở đây; {{detail}}; còn trống trên {{reportedFree}} runner đã báo cáo',
  // wrong sense
  'failures.runnerUpgrade':
    'Bị gián đoạn khi runner cập nhật; lượt chạy sẽ tiếp tục.',
  'failures.queuedExpired': 'Không có runner nào nhận việc kịp thời.',
  'transcript.kinds.checkout': 'Lấy mã nguồn',
  'transcript.tokens': '{{input}} token vào, {{output}} token ra',
  'brief.raw': 'Gốc',
  'runs.workspaceReset.confirm': 'Làm sạch',
  'runs.workspaceReset.done':
    'Lượt chạy tiếp theo bắt đầu từ bản mã nguồn lấy mới.',
  'runs.workspaceReset.description':
    'Lượt chạy tiếp theo bắt đầu từ bản mã nguồn lấy mới và được nhắc khởi tạo lại. Thay đổi chưa đẩy trên runner đó sẽ mất. Thư mục đang dùng tại chỗ không bao giờ bị xóa.',
  'runtimes.quota.workspaceStatus.unpushed': 'Được giữ lại: có commit chưa đẩy',
  'skills.entry.conventional.references': 'Tài liệu agent đọc khi cần.',
  'skills.contentHint':
    'Tên trong phần front matter là tên thư mục của Skill: đổi nó là đổi tên Skill. Mô tả cho agent biết khi nào nên đọc Skill.',
  'skills.newDescription':
    'Viết SKILL.md: front matter có tên và mô tả Skill, rồi nội dung. Thêm tệp ngay bây giờ hoặc sau.',
  'skills.tooManyFiles': 'Một Skill có tối đa {{max}} tệp.',
  'skills.created': 'Đã tạo Skill "{{name}}"',
  'skills.imported': 'Đã nhập Skill "{{name}}".',
  'access.businesses.agents.description':
    'Các agent của nhóm và Skill họ dùng.',
  'runs.status.completed': 'Hoàn tất',
  'runs.status.cancelling': 'Đang dừng',
  'runs.status.dispatched': 'Đã giao cho runner',
  'usage.filters.person': 'Người khởi chạy',
  'usage.groups.person': 'Người khởi chạy',
  'usage.otherUse.units': 'Đơn vị',
  'usage.columns.cacheRead': 'Đọc từ bộ nhớ đệm',
  'envVars.auditAction.set': 'đặt',
  'envVars.runner': 'Runner {{id}}',
  'envVars.actions': 'Thao tác của {{name}}',
  'services.service.actions': 'Thao tác của {{title}}',
  'services.connection.baseUrlHint':
    'Để trống thì dùng địa chỉ mặc định của nhà cung cấp, {{url}}.',
  'services.connection.testing': 'Đang kiểm tra…',
  'prices.tool.rulesHint':
    'Quy tắc là ID mô hình hoặc mẫu tên, chẳng hạn claude-sonnet-4*; quy tắc khớp cụ thể nhất được dùng.',
  'prices.tool.description':
    'Giá mà {{tool}} chạy theo, tính theo mô hình mà từng báo cáo lượt chạy ghi lại.',
  'prices.tool.ruleModel': 'Mô hình hoặc mẫu tên',
  'prices.tool.noneSeen': 'Chưa có lượt chạy {{tool}} nào báo cáo mô hình.',
  'prices.price.readOnly': 'Chỉ người quản lý giá mô hình mới đổi được.',
  'prices.section.title': 'Giá mô hình',
  'prices.section.online': 'Trực tuyến (dịch vụ mô hình)',
  'prices.section.runner': 'Runner (công cụ lập trình)',
  'usage.onlineTool': 'Trực tuyến (dịch vụ mô hình)',
  'usage.pricedNote':
    'Chi phí tính trên {{priced}} trong {{total}} lượt chạy; các mô hình này chưa có giá: {{models}}.',
  'models.title': 'Mô hình',
  'brief.sample':
    'Về một chủ đề bịa ra: {{subject}}. Giá trị có dấu [mẫu] là giá trị dựng sẵn.',
  'brief.previewDescription':
    'Đúng nội dung agent này sẽ nhận ngay bây giờ, với một chủ đề bịa ra. Không có gì được xếp hàng.',
  'access.section': 'Agent',
  'access.businessSection': 'Agent',
};

const flat = (node, path = '', out = {}) => {
  for (const [key, value] of Object.entries(node)) {
    const next = path ? `${path}.${key}` : key;
    if (typeof value === 'string') out[next] = value;
    else if (value && typeof value === 'object') flat(value, next, out);
  }
  return out;
};

const source = flat(plugin);
const changed = {};
for (const [path, value] of Object.entries(source)) {
  let next = value;
  for (const [pattern, to] of RULES) next = next.replace(pattern, to);
  if (next !== value) changed[path] = next;
}
for (const [path, value] of Object.entries(MANUAL)) {
  if (!(path in source) && !path.startsWith('chat.')) {
    console.log(`MANUAL key not in the plugin: ${path}`);
  }
  changed[path] = value;
}

const tree = {};
for (const [path, value] of Object.entries(changed)) {
  const keys = path.split('.');
  let node = tree;
  for (const key of keys.slice(0, -1)) node = node[key] ??= {};
  node[keys.at(-1)] = value;
}

const header = `/**
 * GENERATED by scripts/i18n/agents-vi-words.mjs from the agents plugin's own vi-VN (2.0.0-beta.26): the owner's kept words
 * applied (agent, runner, Skill, API key; never translated, no plural; .agents/rules/i18n-vi.md) and the machine translation's
 * wrong senses fixed ("runner" read "vận động viên chạy bộ"). Do not edit by hand: add a rule or a MANUAL entry to the script.
 * \`agents-vi.ts\` and \`agentsExtra\` (plugins-vi.ts) are merged over it in vi-VN.ts. See .agents/rules/agents.md.
 */
const agentsViPlugin = ${JSON.stringify(tree, null, 2)} as const;

export default agentsViPlugin;
`;
writeFileSync(`${root}client/locales/agents-vi-plugin.ts`, header);

// What still looks wrong in the result: read these by hand.
const result = { ...source, ...changed };
const suspicious =
  /mẫu|Đội|vận động|Á hậu|Trình chạy|Thời gian chạy|Tác |tác tử|Kỹ năng|Phím|Khe |Nhìn thấy|đại lý|Đại /u;
for (const [path, value] of Object.entries(result)) {
  if (suspicious.test(value))
    console.log(`LEFT ${path}: ${value.slice(0, 110)}`);
}
console.log(
  `${Object.keys(changed).length} strings changed of ${Object.keys(source).length}`,
);
