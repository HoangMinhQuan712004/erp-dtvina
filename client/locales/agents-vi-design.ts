/**
 * Layer 4 of the agents plugin's Vietnamese (`.agents/rules/agents.md`, "Vietnamese"; docs/design/lam-lai-ai.md, mục 3 đến 9):
 * the owner-facing rewrite of the AI screens, merged last so it wins over `agents-vi.ts`. Only keys of the plugin's own
 * file; kept words stay English (agent, runner, Skill, API key, token, model).
 */
const agentsViDesign = {
  openAgentSettings: 'Thiết lập trợ lý',
  agents: {
    description:
      'Agent là người trợ lý AI mà nhân viên chọn khi trò chuyện. Mỗi agent chạy bằng một công cụ lập trình (Claude Code, Codex) trên một runner.',
    emptyDescription:
      'Nối runner ở tab Runner, đăng nhập Claude Code hoặc Codex trên máy đó, rồi bấm Thêm agent.',
    howToAdd:
      'Chưa có agent. Nối runner ở tab Runner và đăng nhập Claude Code hoặc Codex trên máy đó. Khi runner báo cáo công cụ, bấm Thêm agent và ghi rõ agent giỏi việc gì. Agent chỉ có trên runner cá nhân thì chỉ làm việc do chủ của runner bắt đầu.',
    available: {
      title: 'Chọn mô hình để tạo agent',
    },
    chatRoles: {
      everyone: 'Mọi người có quyền Dùng trợ lý AI',
    },
    teamDefault: {
      hint: 'Nhân viên mở trợ lý sẽ nói chuyện với agent này, không phải chọn. Chỉ agent đang bật và mở cho mọi người mới làm mặc định của nhóm được.',
    },
  },
  connect: {
    description:
      'Chạy lệnh dưới đây trên một máy riêng hoặc máy ảo đã cài Claude Code hoặc Codex.',
    toolsHint: 'Thường chọn Claude Code và Codex. Đổi lại được ở trang Runner.',
    slotsHint:
      'Số việc runner làm cùng lúc. Máy yếu nên để 1. Đổi lại được ở trang Runner.',
  },
  runtimes: {
    trust: {
      isolationHint:
        'Runner có toàn quyền của người dùng chạy nó và không phải hộp cát: đừng chạy trên máy làm việc chính.',
    },
  },
  services: {
    connection: {
      testNeedsModel: 'Thử gọi nhà cung cấp bằng API key này.',
    },
    models: {
      description:
        'Chọn mỗi mô hình dùng để làm gì: trả lời trò chuyện, hoặc phục vụ tìm kiếm (nhúng văn bản, xếp hạng lại kết quả). Chỉ cần mô hình trò chuyện nếu bạn chỉ muốn trợ lý trả lời.',
      fetch: 'Lấy danh sách mô hình',
      empty:
        'Chưa có mô hình nào. Lấy danh sách từ nhà cung cấp, hoặc nhập ID mô hình rồi bấm Thêm mô hình.',
      dimensions: 'Số chiều vector của {{model}}',
    },
  },
  skills: {
    description:
      'Skill là một tập hướng dẫn viết sẵn để agent làm đúng một việc lặp lại, ví dụ cách rà hoá đơn mua quá hạn. Chưa cần thì bỏ qua.',
    import: 'Nhập Skill',
  },
  usage: {
    groupByValue: 'Theo {{group}}',
    description:
      'Mỗi người, mỗi agent đã dùng bao nhiêu token và chi phí dự kiến theo bảng giá ở tab Giá.',
    filters: { person: 'Người dùng' },
    groups: { person: 'Người dùng' },
    columns: {
      input: 'Token vào',
      output: 'Token ra',
      cacheRead: 'Token đọc từ cache',
      cacheWrite: 'Token ghi vào cache',
    },
  },
  chat: {
    emptyTitle: 'Tôi có thể giúp gì cho bạn?',
    noAgent:
      'Trợ lý chưa được thiết lập. Hãy báo quản trị viên, hoặc nếu bạn là quản trị viên: Cài đặt hệ thống › AI.',
    list: {
      needsMe: 'Chờ tôi xử lý',
      waiting_one: 'Chờ tôi xử lý {{count}}',
      waiting_other: 'Chờ tôi xử lý {{count}}',
    },
  },
  me: {
    effort: {
      description:
        'Mức cao trả lời kỹ hơn nhưng chậm và tốn token hơn; để mặc định nếu không chắc. Nếu công cụ lập trình không hỗ trợ, agent dùng mức mặc định riêng.',
    },
    runtimes: {
      description:
        'Runner là máy chạy agent. Nhân viên thường không cần thẻ này; quản trị viên thêm runner ở Cài đặt hệ thống › AI › Runner.',
    },
  },
} as const;

export default agentsViDesign;
