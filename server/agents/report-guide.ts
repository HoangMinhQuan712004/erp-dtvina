import { commandRef } from '@nocobase/app-plugin-agents/server/tokens';

import { AI_MAX_DAYS, AI_MAX_ROWS, AI_REPORTS } from '../ai-reports/catalog.js';
import { AI_REPORT_WORDS } from '../ai-reports/catalog-words.js';

/**
 * What an assistant is told about the accounting reports (`.agents/rules/agents.md`, "AI đọc dữ liệu"). Two versions of the same
 * rules: the agents on a runner call the command line, the application's own chat calls tools. Plain Vietnamese, written for the
 * model; the list of reports comes from the catalog, so a report added there is told here without a second edit.
 */

const RULES = [
  // Owner order 2026-12-22: the product is called Quốc Thắng ERP on every screen; the model must say so too, whatever its own instructions call the platform.
  'Khi nói với người dùng, gọi hệ thống này là "Quốc Thắng ERP". Không nói "NocoBase" trong câu trả lời, kể cả khi tài liệu hay công cụ dùng tên đó; tên kỹ thuật như lệnh hay tên gói vẫn giữ nguyên khi cần chép.',
  'Số liệu kế toán chỉ lấy từ các báo cáo của ERP, không tự tính lại từ trí nhớ và không bịa số. Không có báo cáo phù hợp hoặc báo cáo trả lỗi thì nói rõ là chưa lấy được số liệu.',
  'Chọn kỳ cho đúng ý người hỏi: "tháng này", "quý trước", "năm nay" đổi ra ngày cụ thể dạng YYYY-MM-DD; hỏi lại nếu không rõ kỳ nào hoặc không biết hôm nay là ngày nào.',
  `Mỗi lần trả lời phải ghi rõ số lấy từ báo cáo nào và kỳ nào (đọc ở trường "source" của kết quả), ví dụ: "Theo báo cáo Cân đối phát sinh, kỳ 2026-01-01 đến 2026-03-31…".`,
  `Mỗi lần gọi chỉ trả tối đa ${AI_MAX_ROWS} dòng và ${AI_MAX_DAYS} ngày. Kết quả có "truncated" là true nghĩa là đã cắt bớt: nói rõ với người hỏi, rồi thu hẹp bộ lọc hoặc xem trang khác (\`page\`). Tổng của cả báo cáo vẫn đầy đủ.`,
  'Chỉ đọc: không có việc nào tạo, sửa hay xoá dữ liệu. Báo cáo chạy bằng quyền của chính người đang hỏi; bị từ chối quyền thì nói với người hỏi và đừng tìm đường khác để lấy số.',
  'Số tiền ở đơn vị tiền của công ty (thường là VND). Khi trả lời, đọc số cho dễ hiểu (phân cách hàng nghìn) và nói rõ nợ, có hay số dư.',
];

const reportLines = (render: (key: string) => string): string =>
  AI_REPORTS.map((entry) => {
    const words = AI_REPORT_WORDS[entry.key];
    return `- ${words.title}: ${render(entry.key)}`;
  }).join('\n');

/** The instructions of every agent on a runner: the reports as commands of the application's command line. */
export const runnerReportInstructions = (cli: string): string =>
  [
    'Bạn có thể đọc báo cáo kế toán của ERP bằng dòng lệnh. Chạy `' +
      commandRef(cli, 'report <tên báo cáo> --help') +
      '` để xem các tham số của từng báo cáo; kết quả là JSON.',
    '',
    'Các báo cáo:',
    reportLines((key) => `\`${commandRef(cli, `report ${key}`)}\``),
    '',
    'Quy tắc:',
    ...RULES.map((rule) => `- ${rule}`),
  ].join('\n');

/** What the application's own chat is told; the model has the reports as tools of the same names. */
export const chatReportGuide = (): string =>
  [
    'Bạn có các công cụ đọc báo cáo kế toán của ERP, mỗi báo cáo một công cụ (tên bắt đầu bằng accounting_). Muốn nói về số liệu kế toán thì gọi công cụ phù hợp.',
    '',
    'Các báo cáo:',
    reportLines(
      (key) => `công cụ ${AI_REPORTS.find((entry) => entry.key === key)!.tool}`,
    ),
    '',
    'Quy tắc:',
    ...RULES.map((rule) => `- ${rule}`),
  ].join('\n');
