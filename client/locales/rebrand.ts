/**
 * Application change (owner order 2026-12-22): the product name a person reads is "Quốc Thắng ERP". Plugins ship their copy
 * with "NocoBase" in it; this file overrides exactly those strings, per language, from the application's locale (never in
 * node_modules). Technical identifiers (`nocobase-runner`, `nocobase-check/`, `@nocobase/*`, Skill names) are not display
 * words and stay. Used under `overrides` by en-US.ts, vi-VN.ts and zh-CN.ts; `tests/client/rebrand-superbase.test.ts`
 * keeps the old name out of every language. Generated once from the plugins' own strings; edit by hand from now on.
 */
export const rebrandEnUS = {
  '@nocobase/app-plugin-authentication': {
    prompt: {
      sso: {
        intro:
          'Turn on single sign-on with {{name}} in this Quốc Thắng ERP application (Better Auth genericOAuth, OIDC).',
      },
      oauth: {
        intro:
          'Turn on sign-in with {{name}} in this Quốc Thắng ERP application. {{name}} is not one of Better Auth’s built-in social providers, so connect it with the generic OAuth plugin (genericOAuth, OAuth 2.0 or OIDC) instead of socialProviders, which only accepts the built-in ids.',
      },
      social: {
        intro:
          'Turn on sign-in with {{name}} in this Quốc Thắng ERP application (Better Auth socialProviders.{{id}}).',
      },
      twoFactor: {
        intro:
          'Turn on two-factor authentication in this Quốc Thắng ERP application (the official Better Auth plugin twoFactor).',
      },
      passkey: {
        intro:
          'Turn on passkeys in this Quốc Thắng ERP application (the official Better Auth plugin passkey, from the @better-auth/passkey package).',
      },
    },
  },
  '@nocobase/app-plugin-mail': {
    dev: {
      send: {
        subjectPlaceholder: 'Quốc Thắng ERP mail test',
        bodyPlaceholder:
          'This message was sent from the Quốc Thắng ERP Mail development page.',
      },
    },
  },
  '@nocobase/app-plugin-knowledge': {
    indexing: {
      agentPrompt:
        'Help me configure knowledge base indexing in this Quốc Thắng ERP application.\n\nRead the application’s AGENTS.md and check the indexing types (type) actually available here. Knowledge currently offers two vector database options: SQLite with sqlite-vec (type sqlite-vec, a local file) and PostgreSQL with pgvector (type pgvector, requiring the vector extension). Explain the available options and their requirements for this deployment. Let me choose before continuing; do not decide for me.\n\nAfter I choose, ask for the necessary information: the index file location for SQLite, or database connection details and whether the vector extension is ready for PostgreSQL. Do not show passwords or API keys.\n\nShow the proposed configuration and get my confirmation before writing it under knowledge.indexing in the application’s config.yaml. Preserve other settings. If the application uses config.yml, edit that existing file instead of creating another one.\n\nValidate the configuration safely and explain how to restart the application. Get my confirmation before restarting or installing dependencies. Then guide me back to index settings to enable indexing, select the instance and an embedding model, and save. Ask for confirmation before calling paid models or rebuilding indexes.',
    },
  },
  '@nocobase/app-plugin-notification': {
    channels: {
      agentPrompt:
        'Configure {{type}} in this Quốc Thắng ERP application. Check the installed notification plugins and use the application configuration mechanism for {{fields}}. Map secrets explicitly from the deployment environment. Keep credentials out of version control. Explain which files and environment variables change, how to restart, and who will receive the channel test.',
    },
  },
  '@nocobase/app-plugin-agents': {
    connect: {
      promptBody:
        'Set up this machine as a Quốc Thắng ERP runtime. Use a VM or isolated environment: agents have full access and the runtime is not a sandbox.\n\nCheck Node.js 24 or newer and that these coding tools are installed and signed in: {{tools}}. Use their official installation methods, not snap packages.\n\nRun this one-time registration command to install the runtime and application CLI, register it, and install its background service:\n{{command}}\n\nResolve common setup problems: ensure the service PATH contains the coding tools (check which codex / which claude in the installation terminal, then run nocobase-runner service install again and restart the service); configure any required proxy for downloads and for the service; resolve npm global install permissions using a user-owned prefix or a Node version manager, without sudo npm install.\n\nFinish with nocobase-runner status and confirm the connection and coding tools. Report any remaining login or network steps for me to complete. Treat the registration credential as a secret and do not include it in your report.',
    },
  },
};

export const rebrandViVN = {
  '@nocobase/app-plugin-mail': {
    dev: {
      send: {
        subjectPlaceholder: 'Kiểm tra thư Quốc Thắng ERP',
        bodyPlaceholder:
          'Tin nhắn này được gửi từ trang phát triển Thư Quốc Thắng ERP.',
      },
    },
  },
  '@nocobase/app-plugin-knowledge': {
    indexing: {
      agentPrompt:
        'Hãy giúp tôi cấu hình chỉ mục cơ sở tri thức cho ứng dụng Quốc Thắng ERP này.\n\nĐọc AGENTS.md và kiểm tra các loại chỉ mục (type) thực sự khả dụng. Có hai phương án cơ sở dữ liệu vector: SQLite với sqlite-vec (type sqlite-vec, tệp cục bộ) và PostgreSQL với pgvector (type pgvector, cần bật phần mở rộng vector). Giải thích các lựa chọn cùng yêu cầu trong môi trường này và để tôi chọn trước khi tiếp tục.\n\nSau khi tôi chọn, hỏi vị trí tệp cho SQLite hoặc thông tin kết nối và trạng thái phần mở rộng vector cho PostgreSQL. Không hiển thị mật khẩu hoặc khóa API.\n\nĐưa ra cấu hình dự kiến và chờ tôi xác nhận trước khi ghi vào knowledge.indexing trong config.yaml. Giữ nguyên các cấu hình khác. Nếu ứng dụng đã dùng config.yml, hãy sửa tệp đó thay vì tạo tệp khác.\n\nKiểm tra cấu hình an toàn và hướng dẫn khởi động lại. Hỏi ý kiến trước khi khởi động lại hoặc cài phụ thuộc. Sau đó hướng dẫn tôi mở lại cài đặt, bật chỉ mục, chọn phiên bản cùng mô hình embedding rồi lưu. Các cuộc gọi mô hình trả phí và tạo lại chỉ mục cũng cần tôi xác nhận.',
    },
  },
  '@nocobase/app-plugin-notification': {
    channels: {
      agentPrompt:
        'Hãy cấu hình {{type}} trong ứng dụng Quốc Thắng ERP này. Kiểm tra các plugin thông báo đã cài và dùng cơ chế cấu hình của ứng dụng cho {{fields}}. Ánh xạ rõ các bí mật từ môi trường triển khai. Không đưa thông tin xác thực vào kho mã. Giải thích tệp và biến môi trường nào thay đổi, cách khởi động lại, và ai sẽ nhận tin thử của kênh.',
    },
  },
};

export const rebrandZhCN = {
  '@nocobase/app-plugin-authentication': {
    prompt: {
      sso: {
        intro:
          '请在这个 Quốc Thắng ERP 应用里开启 {{name}} 单点登录（Better Auth genericOAuth，OIDC）。',
      },
      oauth: {
        intro:
          '请在这个 Quốc Thắng ERP 应用里开启 {{name}} 登录。{{name}} 不是 Better Auth 内置的社交提供方，请用通用 OAuth 插件（genericOAuth，支持 OAuth 2.0 和 OIDC）接入，不要写进只接受内置标识的 socialProviders。',
      },
      social: {
        intro:
          '请在这个 Quốc Thắng ERP 应用里开启 {{name}} 登录（Better Auth socialProviders.{{id}}）。',
      },
      twoFactor: {
        intro:
          '请在这个 Quốc Thắng ERP 应用里开启两步验证（Better Auth 官方插件 twoFactor）。',
      },
      passkey: {
        intro:
          '请在这个 Quốc Thắng ERP 应用里开启通行密钥（Better Auth 官方插件 passkey，在 @better-auth/passkey 包里）。',
      },
    },
  },
  '@nocobase/app-plugin-mail': {
    dev: {
      send: {
        subjectPlaceholder: 'Quốc Thắng ERP 邮件测试',
        bodyPlaceholder: '这封邮件由 Quốc Thắng ERP 邮件开发工具发送。',
      },
    },
  },
  '@nocobase/app-plugin-knowledge': {
    indexing: {
      agentPrompt:
        '请帮我为当前 Quốc Thắng ERP 应用配置知识库索引。\n\n先阅读应用的 AGENTS.md，检查本应用实际可用的索引类型（type）。知识库目前支持两种向量数据库方案：SQLite + sqlite-vec（type 为 sqlite-vec，将向量保存在本地 SQLite 文件中）和 PostgreSQL + pgvector（type 为 pgvector，需要数据库服务并启用 vector 扩展）。请结合本应用的部署情况，说明可用方案及各自需要准备的信息，让我选择后再继续，不要直接替我决定。\n\n我选定后，再收集必要信息：选择 SQLite 时，确认索引文件的保存位置；选择 PostgreSQL 时，确认数据库连接信息，以及 vector 扩展是否已准备好。不要在对话中展示密码或 API Key。\n\n请先给出准备修改的配置，征得我确认后，再写入应用 config.yaml 的 knowledge.indexing，保留其他配置。如果应用实际使用 config.yml，请修改现有文件，不要另建 config.yaml。\n\n修改后安全检查配置，并告诉我如何重启应用。重启或安装依赖需要先征得我同意。最后引导我重新打开索引设置，开启索引、选择实例和向量模型并保存。调用付费模型或重建索引前，也要先向我确认。',
    },
  },
  '@nocobase/app-plugin-notification': {
    channels: {
      agentPrompt:
        '请在这个 Quốc Thắng ERP 应用里配置「{{type}}」。先确认已注册对应的通知插件，再根据应用配置机制设置 {{fields}}。请显式映射部署环境变量，将凭据保存在仓库之外。完成后列出修改的文件和部署所需的环境变量，说明如何重启、如何测试，以及测试消息将发给谁。',
    },
  },
  '@nocobase/app-plugin-agents': {
    connect: {
      promptBody:
        '请将这台机器配置为 Quốc Thắng ERP 运行环境。建议使用虚拟机或隔离环境：Agent 拥有完全权限，运行环境不是沙箱。\n\n检查 Node.js 24 或更高版本，以及这些编码工具是否已安装并登录：{{tools}}。使用工具的官方安装方式，不要使用 snap 版工具。\n\n运行以下含一次性凭证的注册命令，安装运行环境和应用 CLI，注册运行环境并安装为后台服务：\n{{command}}\n\n处理常见问题：确保服务的 PATH 包含编码工具（在安装终端确认 which codex / which claude，然后重新执行 nocobase-runner service install 并重启服务）；按需为下载和后台服务配置代理；npm 全局安装权限不足时使用当前用户拥有的安装目录或 Node 版本管理器，不要使用 sudo npm install。\n\n最后执行 nocobase-runner status，确认已连上并检测到编码工具。告诉我还需要亲自完成哪些登录或网络步骤。注册凭证属于密钥，请勿写入结果报告。',
    },
  },
};

/**
 * Rewrites the product name in every string of a locale: the template's own copy (`system/`, which an upgrade replaces
 * and which we must not edit) and the plugin overrides the application already holds. Returns a copy; lowercase
 * identifiers (`nocobase-runner`, `@nocobase/*`) are not touched because only the capitalised name is replaced.
 */
export function rebrand<T>(resource: T): T {
  if (typeof resource === 'string') {
    // Most strings never held the old name; skipping the copy keeps the walk cheap.
    return (
      resource.includes('NocoBase')
        ? resource
            .replaceAll('NocoBase 3', 'Quốc Thắng ERP')
            .replaceAll('NocoBase', 'Quốc Thắng ERP')
        : resource
    ) as T;
  }
  if (Array.isArray(resource)) {
    return resource.map((item: unknown) => rebrand(item)) as T;
  }
  if (resource && typeof resource === 'object') {
    // Application change (perf-load, 2026-12-14): the dictionary has tens of thousands of strings and only a few hold
    // the old name; a plain loop that rewrites only the changed branches replaces `entries/fromEntries`, which built
    // two arrays per node (about 40 ms at start-up). The result is the same object when nothing changed.
    const source = resource as Record<string, unknown>;
    let copy: Record<string, unknown> | undefined;
    for (const key in source) {
      const value = source[key];
      const next = rebrand(value);
      if (next !== value) {
        copy ??= { ...source };
        copy[key] = next;
      }
    }
    return (copy ?? resource) as T;
  }
  return resource;
}
