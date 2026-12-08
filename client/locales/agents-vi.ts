/**
 * Vietnamese copy of the agents plugin (`@nocobase/app-plugin-agents`, 2.0.0-beta.26) corrected to the owner's kept words
 * (.agents/rules/i18n-vi.md): agent, runner and Skill stay English and have no plural. Generated once from the plugin's own
 * vi-VN file by replacing words only (the plugin's other strings are used as shipped); a plugin upgrade that adds keys
 * needs the same pass. Used as `overrides['@nocobase/app-plugin-agents']` in `vi-VN.ts`. See .agents/rules/agents.md.
 */
const agentsViOverrides = {
  agents: {
    title: 'Agent',
    description:
      'Thêm Agent từ các mô hình mà runner báo cáo. Agent điều phối giao từng bước của nhiệm vụ cho Agent có mô tả phù hợp.',
    fromRunners: 'Agent từ runner',
    display: {
      search: 'Tìm kiếm mô hình hoặc nhà cung cấp',
    },
    filterLabel: 'Hiển thị Agent',
    filters: {
      unreported: 'Không có runner {{count}}',
    },
    loadFailed: 'Không thể tải các Agent',
    emptyTitle: 'Chưa có Agent',
    emptyDescription:
      'Kết nối runner có công cụ lập trình đã đăng nhập, rồi thêm Agent từ “Các mô hình khả dụng”.',
    howToAdd:
      'Để thêm Agent, hãy cài công cụ lập trình trên một runner và đăng nhập một mô hình bạn được dùng: khi runner báo cáo nó, hãy thêm từ Mô hình khả dụng và ghi rõ nó giỏi việc gì. Agent chỉ có trên runner cá nhân chỉ làm các nhiệm vụ do chủ sở hữu của chúng khởi động.',
    columns: {
      agent: 'Agent',
      goodAt: 'Thế mạnh',
      where: 'Chạy ở đâu',
    },
    where: {
      none: 'Không có runner',
      team_one: '{{count}} runner của nhóm',
      team_other: '{{count}} runner của nhóm',
      personal_one: '{{count}} runner cá nhân đang trực tuyến',
      personal_other: '{{count}} runner cá nhân đang trực tuyến',
      noneOnline: 'Hiện tại không có runner nào trực tuyến',
      both: 'Dùng chung {{team}}, cá nhân {{personal}}',
      personalOnly: 'Chỉ có runner cá nhân',
    },
    state: {
      unreported: 'Không có runner',
    },
    enable: {
      reportedBy_one: '{{count}} runner đang trực tuyến báo cáo: {{names}}.',
      reportedBy_other: '{{count}} runner đang trực tuyến báo cáo: {{names}}.',
      noRunnerNow: 'Hiện tại không có runner nào có nó trực tuyến.',
      goodAtHint:
        'Agent điều phối quyết định những gì sẽ giao cho Agent này bằng những lời này. Nói những gì nó phù hợp và những gì nó không.',
      effortHint:
        'Agent điều phối không thể thay đổi nó khi bàn giao công việc.',
      personalOnly:
        'Chỉ runner cá nhân có nó: Agent điều phối chỉ giao cho nó các nhiệm vụ do chủ sở hữu của chúng khởi động.',
    },
    available: {
      description:
        'Chỉ những công cụ được chọn trên runner mới được phát hiện và xuất hiện ở đây. Các tổ hợp được ứng dụng đề xuất sẽ tự tạo và tự bật ngay khi một runner báo cáo chúng; hãy thêm agent từ bất kỳ tổ hợp nào khác.',
      setupCommand: 'Chạy {{command}} trên runner.',
      goodAtNeeded: 'Thế mạnh là gì?',
    },
    chatRoles: {
      hint: 'Thành viên không có những vai trò này sẽ không thấy agent trong bảng trò chuyện và không thể bắt đầu cuộc trò chuyện với agent đó. Quyền quản lý agent không thay đổi quyền trò chuyện. Chỉ root mới có thể trò chuyện với mọi agent.',
    },
    detail: {
      readOnly:
        'Bạn có thể xem agent này. Chỉ người quản lý agent mới có thể chỉnh sửa.',
      tabs: {
        skills: 'Skill mặc định',
      },
      actionsHint:
        'Mọi agent có cùng các thao tác do plugin của ứng dụng khai báo. Agent chỉ thực hiện khi người kích hoạt cũng có quyền: để ai đó làm được việc gì qua agent, hãy cấp quyền đó cho vai trò của họ trong',
      actionsNone: 'Agent này chưa có thao tác nghiệp vụ.',
      reachHint:
        'Chọn một người để xem họ có thể thực hiện thao tác nào trong số này qua agent.',
      reachAll: '{{name}} có thể làm tất cả qua agent này.',
      reachNone:
        'Vai trò của {{name}} không có quyền nào trong số này, nên agent không thể làm gì cho họ.',
      skillsHint:
        'Skill mặc định của nhóm được dùng trong mọi lần chạy của mọi agent. Bạn có thể thay đổi trên trang Skill.',
      skillsNone: 'Nhóm chưa có Skill mặc định.',
      skillsUnavailable: 'Bạn cần quyền xem Skill để xem danh sách này.',
    },
    teamDefault: {
      label: 'Agent mặc định của nhóm',
      hint: 'Cuộc trò chuyện mới sẽ dùng agent này trừ khi người dùng đã chọn agent mặc định riêng. Chỉ agent đang bật mà mọi thành viên đều có quyền trò chuyện mới có thể làm mặc định của nhóm.',
      saved: 'Đã lưu agent mặc định của nhóm',
    },
  },

  agentTypes: {
    runner: 'Runner',
    label: 'Loại agent',
    onlineHint:
      'Câu trả lời trong vài giây trên máy chủ thông qua dịch vụ mô hình. Không cần runner; nó không thể chạm vào mã.',
    runnerHint:
      'Điều khiển công cụ mã hóa trong runner và hoạt động trong thư mục đang hoạt động: mã, tệp, lệnh.',
  },
  agentSkills: {
    title: 'Skill',
    manage: 'Quản lý Skill',
    placeholder: 'Chọn Skill',
    empty: 'Chưa có Skill.',
    save: 'Lưu Skill',
  },
  brief: {
    agentPrompt: 'Lời nhắc của agent (do bạn viết)',
    previewPlaceholders:
      'Các ghi chú trong ngoặc về runner được điền vào bởi runner chạy nó: các thư mục làm việc của nó và lời nhắc khởi tạo của các thư mục mà nó vừa chuẩn bị.',
    placeholders:
      'Trình giữ chỗ {{runner.…}} được điền vào bởi runner chạy nó: các thư mục làm việc của nó và lời nhắc khởi tạo của các thư mục mà nó vừa chuẩn bị.',
    layers: {
      agent: 'Lời nhắc của agent',
    },
  },
  envVars: {
    description:
      'Được chuyển đến công cụ mã hóa trong mỗi lần chạy và được ẩn trong các bản ghi lần chạy; các giá trị không được hiển thị lại sau khi lưu. Bất kỳ ai có thể sử dụng Agent dùng chung đều có thể nhận các giá trị này trên máy tính của riêng họ; đánh dấu các bí mật có rủi ro cao "Chỉ runner của nhóm".',
    teamRunnersOnly: 'Chỉ runner của nhóm',
    teamRunnersOnlyHint:
      'Nếu không có nó, một lần chạy sẽ gửi giá trị đến runner thực hiện nó, bao gồm cả runner cá nhân của bất kỳ ai có thể sử dụng Agent. Với nó, chỉ có runner nhóm mới thực hiện các lần chạy có biến này.',
    teamRunnersOnlyBadge: 'Chỉ runner của nhóm',
    fromRunner: 'Lấy từ runner',
    fromRunnerHint:
      'Không có giá trị nào được giữ ở đây: runner thực hiện một lần chạy cung cấp giá trị đó từ máy của chính nó, được đặt ở đó bằng {{command}} hoặc được truyền bằng `--pass-env`. Một runner không cung cấp nó sẽ không chạy được trước khi bắt đầu.',
    fromRunnerBadge: 'Từ runner',
    valueRequired: 'Nhập một giá trị hoặc tiếp tục lấy giá trị đó từ runner.',
    runner: 'Runner {{id}}',
  },
  usage: {
    description:
      'Agent nào đang chạy đã được sử dụng và giá của chúng ở mức giá mô hình hiện tại.',
    onlineTool: 'Trực tuyến (dịch vụ mô hình)',
    pricedNote:
      'Chi phí bao gồm {{priced}} của số lần chạy {{total}}; các mô hình này chưa có giá: {{models}}.',
    filters: {
      agent: 'Agent',
      allAgents: 'Tất cả Agent',
    },
    groups: {
      agent: 'Agent',
      type: 'Loại agent',
    },
  },
  defaultSkills: {
    title: 'Skill mặc định',
    description: 'Mọi Agent làm việc ở đây đều có những Skill này.',
    save: 'Lưu Skill',
    saved: 'Đã lưu các Skill mặc định.',
  },
  runs: {
    unknownAgent: 'Agent',
    filters: {
      agent: 'Agent',
      allAgents: 'Tất cả Agent',
    },
    workspaceReset: {
      description:
        'Lần chạy tiếp theo bắt đầu từ lần thanh toán mới và được đưa ra lời nhắc khởi tạo lại. Những thay đổi không được đẩy sẽ bị mất trong runner đó. Một thư mục được sử dụng tại chỗ sẽ không bao giờ bị xóa.',
    },
  },
  transcript: {
    kinds: {
      text: 'Agent',
    },
  },
  failures: {
    runnerOfflineBeforeStart: 'Runner ngoại tuyến trước khi bắt đầu chạy.',
    runnerOffline: 'Runner ngoại tuyến.',
    leaseExpired: 'Runner đã ngừng báo cáo.',
    startTimeout: 'Runner không bắt đầu chạy đúng lúc.',
    cliUnavailable: 'Runner không thể cài đặt ứng dụng CLI.',
    toolAuth: 'Công cụ mã hóa không được đăng nhập trong runner.',
    contextOverflow: 'Cuộc trò chuyện kéo dài quá lâu đối với mô hình.',
    queuedExpired: 'Không có runner nào được thực hiện kịp thời.',
    policyRefused:
      'Không có chính sách nào của runner cho phép nó thực hiện công việc này.',
    prepareNetwork:
      'Runner không thể tiếp cận máy chủ lưu trữ trong khi chuẩn bị chạy.',
  },
  runtimes: {
    lastSeen: 'Hoạt động lần cuối {{time}}',
    toolSlots: {
      label: 'Giới hạn theo từng công cụ lập trình',
      hint: 'Số lượt chạy tối đa của mỗi công cụ lập trình cùng lúc, ví dụ ít hơn với công cụ có gói đăng ký chỉ cho vài phiên. Để trống một ô thì công cụ đó chỉ bị giới hạn bởi tổng số lượt chạy cùng lúc.',
      inputLabel: 'Số lượt chạy {{tool}} cùng lúc',
      overTotal:
        'Giới hạn của {{tools}} cao hơn tổng số lượt chạy cùng lúc ({{slots}}): thực tế chỉ chạy tối đa {{slots}} lượt cùng lúc.',
      noneChecked: 'Hãy chọn công cụ lập trình ở trên để đặt giới hạn.',
    },
    toolTable: {
      limit: 'Cùng lúc',
    },
    detail: {
      general: 'Chung',
      version: 'Phiên bản {{version}}',
      toolsDescription:
        'Các công cụ lập trình runner báo cáo. Việc của công cụ đang tắt, chưa đăng nhập hoặc hết hạn mức sẽ không được giao cho runner này.',
      readOnly: 'Chỉ chủ sở hữu mới đổi được runner này.',
      owner: 'Chủ sở hữu: {{name}}',
    },
    columns: {
      version: 'Phiên bản',
      lastSeen: 'Hoạt động lần cuối',
    },
    status: {
      updatePending: 'Runner đang chờ cập nhật',
      pruning: 'Runner đang dọn dẹp kho chung',
    },
    upgrade: {
      title: 'Có bản runner mới hơn cho {{name}}',
    },
    quota: {
      runColumns: {
        agent: 'Agent',
      },
      hint: 'Dấu tự xóa vào thời điểm đặt lại đã biết, hoặc khi công cụ báo lại còn hạn ngạch. Chỉ xóa thủ công sau khi xác nhận hạn ngạch đã được khôi phục. Chỉ chủ sở hữu runner và quản trị viên mới có thể xóa dấu.',
    },
    workspaces: {
      oldRunner: 'Runner này chưa cung cấp lý do chẩn đoán',
      decision: {
        ownershipUnknown:
          'Không thể xác nhận: không thể xác minh quyền sở hữu của runner',
      },
    },
    title: 'Runner',
    description:
      'Các Runner đang kết nối, agent chạy trên đó và các công cụ lập trình mà mỗi Runner báo cáo.',
    add: 'Thêm runner',
    loadFailed: 'Không thể tải runner',
    emptyTitle: 'Chưa có runner nào được kết nối',
    emptyDescription:
      'Sau khi kết nối một runner, các agent sẽ nhận việc trên đó bằng công cụ lập trình của runner.',
    noneConnected: 'Không có runner nào được kết nối.',
    revokedList_one: '{{count}} đã thu hồi runner',
    revokedList_other: '{{count}} đã thu hồi runner',
    policy: {
      description:
        'Chủ sở hữu runner cho phép nó lấy những gì, như đã báo cáo. Nó được thay đổi trên máy chứ không phải ở đây.',
      agents: 'Agent',
    },
    variables: {
      description:
        'Các biến mà lượt chạy lấy từ runner, chỉ hiện tên; giá trị nằm trên máy runner. Đặt biến trên máy đó bằng `nocobase-runner env set NAME` hoặc chuyển qua bằng `--pass-env NAME`.',
      none: 'Không có: lượt chạy cần một biến từ runner sẽ báo lỗi ở đây trước khi bắt đầu.',
      unknown:
        'Chưa báo cáo: runner này cũ hơn tính năng này. Hãy cập nhật runner để xem.',
    },
    jobs: {
      hint: 'Các bước dựng và việc khác do ứng dụng cấu hình, chạy mà không cần mô hình. Runner này báo hỗ trợ: {{kinds}}.',
      unsupported:
        'Runner này chưa nhận được loại việc này. Hãy cập nhật runner để bật tính năng.',
    },
    upgradeRequired: {
      older:
        'Runner phiên bản {{version}} dùng giao thức agent {{protocol}}; ứng dụng này cần giao thức {{required}}. Runner vẫn kết nối nhưng không nhận việc cho đến khi được cập nhật.',
      latest:
        'Ứng dụng này cung cấp runner phiên bản {{latest}}. Chạy lệnh sau trên máy của runner để cập nhật:',
      title: 'Runner này cần nâng cấp',
      newer:
        'Runner phiên bản {{version}} dùng giao thức agent {{protocol}}, khác giao thức {{required}} của ứng dụng này. Runner vẫn kết nối nhưng không nhận việc cho đến khi cập nhật lên bản runner mà ứng dụng này cung cấp.',
      noLatest:
        'Cài runner dùng giao thức {{required}}, hoặc chạy lệnh sau trên máy của runner này để cập nhật:',
      reinstall:
        'Runner này không cho biết nó được cài bằng cách nào. Hãy cài lại trên máy của nó bằng lệnh ở hộp Thêm runner.',
    },
    tool: {
      offHint: 'Tắt: công việc cho công cụ này không được gửi tới runner này.',
    },
    trust: {
      label: 'Dùng cho ai',
      team: 'Dùng chung',
      teamHint:
        'Việc của mọi người đều chạy được trên runner này, kèm biến và bí mật của họ. Dành cho máy chủ hoặc máy ảo dùng chung.',
      isolationHint:
        'Với cả runner cá nhân lẫn dùng chung, hãy chạy runner trong máy ảo hoặc môi trường cô lập: Agent có toàn quyền truy cập và runner không phải hộp cát.',
      ownerOnlyHint:
        'Chỉ chạy công việc bạn bắt đầu. Giá trị mặc định cho runner mà bạn thêm vào.',
      personalOnly:
        'Runner này sẽ mang tính cá nhân: nó chỉ chạy công việc bạn bắt đầu. Bạn có thể chia sẻ nó với nhóm sau.',
    },
    share: {
      description:
        'Lượt chạy của người khác sẽ chạy trên runner này, kèm biến và bí mật của họ, và agent đọc được mọi thứ trên máy. Chỉ chia sẻ khi bạn chắc chắn tin cậy những người đó.',
    },
    edit: {
      slotsHint: 'Số việc runner chạy cùng lúc.',
    },
    revoke: {
      description:
        'Runner dừng ở yêu cầu kế tiếp và các lượt chạy nó đang giữ quay lại hàng đợi. Muốn kết nối lại, hãy thêm runner mới.',
    },
    delete: {
      description:
        'Runner đã thu hồi sẽ bị xoá khỏi danh sách. Lịch sử các lượt chạy của nó vẫn được giữ.',
    },
  },
  connect: {
    title: 'Thêm runner',
    description:
      'Chạy lệnh dưới đây trên máy đã cài công cụ lập trình: máy riêng, máy ảo hoặc thiết bị của bạn. Agent chạy ở đó với toàn quyền của người dùng chạy runner, đọc và sửa được mọi thứ người đó đọc và sửa được, kể cả khoá SSH và thông tin đăng nhập khác. Runner không phải ranh giới bảo mật: hãy chạy nó bằng một người dùng riêng, trong container hoặc máy ảo, không dùng máy làm việc chính.',
    run: 'Chạy lệnh này trên máy đó. Lệnh tải runner (nocobase-runner) và công cụ dòng lệnh erp2 từ ứng dụng này, đăng ký runner rồi khởi động runner mỗi khi máy đăng nhập:',
    nodeRequired:
      'Máy cần Node.js 24 trở lên (kiểm tra bằng node --version). Nếu thiếu, lệnh sẽ dừng và chỉ cách cài.',
    installed:
      'Đã cài sẵn nocobase-runner? Chỉ cần đăng ký nó với ứng dụng này:',
    tokenOnce:
      'Lệnh mang mã đăng ký dùng một lần cho runner "{{trust}}". Mã dùng được một lần, hết hạn lúc {{time}}.',
    after:
      'Vài giây sau, runner hiện trong danh sách cùng các công cụ lập trình nó tìm thấy. Công cụ nào báo chưa đăng nhập thì đăng nhập ngay trên máy đó (ví dụ gõ claude hoặc codex).',
    tokenTools: 'Công cụ lập trình: {{tools}}.',
    tools: 'Công cụ lập trình',
    toolsHint:
      'Runner này chỉ nhận việc của các công cụ đã chọn. Bạn đổi lại được bất cứ lúc nào ở trang Runner.',
    toolsRequired: 'Chọn ít nhất một công cụ lập trình.',
    slots: 'Số lượt chạy cùng lúc tối đa',
    slotsHint:
      'Số việc runner chạy cùng lúc. Bạn đổi lại được bất cứ lúc nào ở trang Runner.',
    tokenSlots: 'Số lượt chạy cùng lúc tối đa: {{slots}}.',
    tokenToolSlots: 'Giới hạn theo từng công cụ lập trình: {{limits}}.',
    advanced: 'Nâng cao: giới hạn theo từng công cụ lập trình',
    createCredential: 'Tạo lệnh cài đặt',
    connected: '{{name}} đã kết nối.',
    done: 'Xong',
    manual: 'Hoặc tự cài đặt',
    promptTitle: 'Nhờ agent cài giúp',
    promptCopy: 'Sao chép lời nhắc cho agent',
    promptShow: 'Xem lời nhắc',
    promptHide: 'Ẩn lời nhắc',
    promptHint:
      'Sao chép lời nhắc này cho một agent (Claude Code, Codex…) đang chạy trên máy đích, agent sẽ làm các bước bên dưới thay bạn. Lời nhắc chứa mã đăng ký dùng một lần: chỉ đưa cho đúng agent đó.',
    windowsPowerShell:
      '1. Cài WSL: chạy lệnh sau trong PowerShell, rồi khởi động lại Windows:',
    windowsUbuntu:
      '2. Mở Ubuntu (WSL) và chạy lệnh Linux bên dưới. Node.js và các công cụ lập trình cũng phải cài bên trong Ubuntu, không cài ở Windows.',
    windowsNetwork:
      'Nếu WSL không ra được internet, hãy bật chế độ mạng phản chiếu (mirrored networking) cho WSL.',
    promptWindows:
      'TRƯỚC TIÊN, kiểm tra xem bạn có đang chạy bên trong WSL Ubuntu hay không. Nếu KHÔNG, hãy DỪNG LẠI: không chạy lệnh cài đặt hay đăng ký nào. Báo người dùng chạy wsl --install trong PowerShell, khởi động lại Windows, mở agent bên trong WSL Ubuntu rồi chạy lại lời nhắc này. CHỈ khi đã ở trong WSL Ubuntu mới làm tiếp các bước bên dưới. Cài cả Node.js và các công cụ lập trình bên trong WSL. Nếu WSL không ra được internet, hãy bật chế độ mạng phản chiếu.\n\n',
    promptBody:
      'Hãy thiết lập máy này làm runner của ứng dụng. Chỉ dùng máy ảo hoặc môi trường cô lập: agent có toàn quyền và runner không phải hộp cát.\n\nKiểm tra máy có Node.js 24 trở lên và các công cụ lập trình sau đã cài và đăng nhập: {{tools}}. Dùng cách cài chính thức của từng công cụ, không dùng gói snap.\n\nChạy lệnh đăng ký dùng một lần dưới đây để cài runner và công cụ dòng lệnh của ứng dụng, đăng ký và cài dịch vụ chạy nền:\n{{command}}\n\nNếu gặp sự cố thường gặp: bảo đảm PATH của dịch vụ có các công cụ lập trình (kiểm tra which codex hoặc which claude trong terminal, rồi chạy lại nocobase-runner service install và khởi động lại dịch vụ); cấu hình proxy nếu việc tải về hoặc dịch vụ cần; xử lý quyền cài npm toàn cục bằng prefix của người dùng hoặc trình quản lý phiên bản Node, không dùng sudo npm install.\n\nKết thúc bằng nocobase-runner status và xác nhận runner đã kết nối cùng các công cụ lập trình. Cho tôi biết những bước đăng nhập hoặc mạng còn lại tôi phải tự làm. Mã đăng ký là bí mật, đừng ghi vào báo cáo.',
    system: {
      macos: 'macOS',
      linux: 'Linux',
      windows: 'Windows (WSL)',
    },
  },
  chat: {
    availability: {
      noRunner: 'Không có runner trực tuyến, không thể chọn',
    },
    offline: {
      noRunner: 'Hiện không có runner nào trực tuyến cho {{name}}',
      othersPersonal:
        'Chỉ môi trường cá nhân của người khác có {{name}}. Hãy kết nối runner của bạn',
    },
    notice: {
      switchedToOnline:
        '{{own}} hiện không có runner nào dành cho bạn, vì vậy {{name}} sẽ trả lời cho đến khi {{own}} quay trở lại.',
      onlineFallbackUnavailable:
        'Agent dự phòng trực tuyến không thể trả lời ({{reason}}). Cuộc trò chuyện này vẫn ở lại với {{own}} trong khi chờ runner.',
    },
    steps: {
      waiting: 'Đang chờ runner nhận việc…',
    },
    agents: {
      hint: 'Liệt kê các Agent được kích hoạt và cho biết lý do tại sao hiện tại người ta không thể trả lời bạn. Các câu trả lời chạy theo trình tự: câu trả lời đầu tiên đợi một người nhận, thường là vài giây.',
      runnerAgents: 'Agent',
      mixedHint:
        'Chọn mô hình trực tuyến hoặc agent trên runner để trò chuyện.',
      field: 'Agent: {{name}}',
      chatHint:
        'Liệt kê các agent đang bật và lý do một agent chưa thể trả lời. Phản hồi trực tuyến dùng mô hình của ứng dụng. Các agent khác chờ runner sẵn sàng.',
    },
    ask: 'Hỏi agent',
    launcher: 'Mở agent',
    closeLauncher: 'Đóng agent',
    anyAgent: 'Agent',
    noAgent:
      'Chưa có agent hay mô hình nào để trò chuyện. Quản trị viên thêm dịch vụ mô hình ở Cài đặt hệ thống › AI › Dịch vụ mô hình, rồi chọn mô hình trò chuyện mặc định.',
    chooseAgent:
      'Chọn đối tượng trò chuyện bên dưới. Để luôn bắt đầu với một agent, hãy đặt agent mặc định trong hồ sơ của bạn.',
    modes: {
      runner: 'Agent trên runner',
      switchToRunner: 'Chuyển sang agent trên runner',
    },
    history: {
      agent: 'Agent',
    },
    list: {
      offline: 'Runner ngoại tuyến',
    },
    transcript: {
      kinds: {
        text: 'Agent',
      },
    },
    runtime: 'Runner',
    agent: 'Agent',
  },
  models: {
    description:
      'Các dịch vụ mô hình gọi Agent trực tuyến và các mô hình mà mỗi dịch vụ cung cấp: mô hình trò chuyện cho các Agent, mô hình nhúng và xếp hạng lại để tìm kiếm.',
    title: 'Dịch vụ mô hình',
  },
  defaultModel: {
    description:
      'Các Agent trực tuyến không có mô hình trả lời riêng của họ với nó, chẳng hạn như một Agent mới hoặc một Agent đi kèm với ứng dụng.',
  },
  services: {
    list: 'Dịch vụ mô hình',
    empty: {
      title: 'Chưa có dịch vụ mô hình',
      description:
        'Sau khi bạn thêm dịch vụ mô hình, các Agent trực tuyến có thể trả lời thông qua dịch vụ đó.',
      readOnly: 'Yêu cầu quản trị viên thêm dịch vụ mô hình.',
    },
    add: {
      title: 'Thêm dịch vụ mô hình',
    },
    status: {
      noKey: 'Không có API key',
    },
    service: {
      enabledHint:
        'Các Agent trực tuyến chỉ có thể sử dụng các mô hình của nó khi nó đang bật.',
      deleteDescription:
        'Các agent sử dụng mô hình của nó sẽ ngừng trả lời cho đến khi họ được cung cấp một mô hình khác và giá mô hình của nó sẽ bị xóa.',
    },
    connection: {
      apiKey: 'API key',
      keyPlaceholder: 'Dán API key',
      baseUrlHint: 'Để trống sử dụng mặc định của nhà cung cấp, {{url}}.',
    },
    models: {
      description:
        'Kiểm tra các mô hình mà dịch vụ này cung cấp và cho biết mỗi mô hình dùng để làm gì: mô hình trò chuyện trả lời Agent, mô hình nhúng văn bản chỉ mục cho tìm kiếm, sắp xếp lại mô hình theo thứ tự kết quả tìm kiếm. Một mô hình nhúng có thể yêu cầu các vectơ có kích thước.',
      addPlaceholder: 'ID mô hình',
    },
  },
  prices: {
    section: {
      title: 'Giá mô hình',
      online: 'Trực tuyến (dịch vụ mô hình)',
    },
    price: {
      readOnly: 'Chỉ người quản lý giá mô hình mới có thể thay đổi chúng.',
    },
    tool: {
      noneSeen: 'Chưa có đợt chạy {{tool}} nào báo cáo mô hình.',
      rulesHint:
        'Quy tắc là ID mô hình hoặc mẫu tên, chẳng hạn claude-sonnet-4*; quy tắc khớp cụ thể nhất được dùng.',
    },
  },
  skills: {
    globalMountDescription:
      'Lưu ngay lập tức. Tất cả các lần chạy trong tương lai đều nhận được Skill này.',
    title: 'Skill',
    new: 'Skill mới',
    newTitle: 'Skill mới',
    newDescription:
      'Viết SKILL.md: tên đầu của nó và mô tả Skill. Thêm tập tin ngay bây giờ hoặc sau này.',
    breadcrumb: 'Skill',
    loadFailed: 'Không thể tải Skill',
    backToList: 'Trở lại Skill',
    emptyTitle: 'Chưa có Skill',
    emptyDescription:
      'Sau khi bạn thêm một Skill, các Agent sẽ đọc SKILL.md của nó bất cứ khi nào có nhiệm vụ yêu cầu.',
    emptyReadOnly: 'Yêu cầu quản trị viên thêm một Skill.',
    contentHint:
      'Tên của vấn đề phía trước là tên thư mục của Skill: thay đổi nó sẽ đổi tên Skill. Mô tả cho các Agent biết khi nào nên đọc nó.',
    emptyContent: 'Skill này chưa có nội dung.',
    created: 'Tạo ra Skill "{{name}}"',
    deleted: 'Đã xóa Skill "{{name}}".',
    delete: 'Xóa Skill',
    deleteTitle: 'Xóa Skill "{{name}}"?',
    deleteDescription:
      'Mọi Agent và mọi nơi sử dụng Skill này làm mặc định đều sẽ mất nó.',
    readOnly:
      'Chỉ người tạo Skill và quản trị viên không gian làm việc mới có thể thay đổi Skill này.',
    conflict:
      'Người khác vừa thay đổi Skill này. Phiên bản mới nhất đã được tải; thử lại.',
    conflictTitle: 'Có người khác vừa thay đổi Skill này',
    mountedAgents: 'Agent kèm theo',
    defaults: 'Skill mặc định của: {{places}}.',
    skillTooLarge: 'Một Skill có tối đa {{max}}.',
    tooManyFiles: 'Một Skill có thể giữ được hầu hết các tệp {{max}}.',
    import: 'Nhập',
    imported: 'Nhập Skill "{{name}}".',
    tree: {
      label: 'Tệp Skill',
    },
    entry: {
      root: 'Thư mục Skill (/)',
      conventional: {
        scripts: 'Mã mà Agent có thể chạy.',
        references: 'Agent tài liệu đọc khi họ cần.',
      },
      problems: {
        reserved: 'SKILL.md bản thân nó là Skill; chọn tên khác.',
      },
    },
    frontMatter: {
      reasons: {
        taken: 'Một Skill khác có tên này; chọn cái khác.',
      },
    },
    template: {
      description: 'Skill này có tác dụng gì và khi nào Agent nên sử dụng nó.',
      title: 'Skill mới',
      whenToUseHint: 'Mô tả các nhiệm vụ đòi hỏi Skill này.',
    },
    columns: {
      agents: 'Agent',
    },
    versions: {
      description:
        'Mỗi lần lưu tạo một phiên bản mới; các agent luôn nhận được phiên bản mới nhất.',
      restoreDescription:
        'Nó được lưu lại dưới dạng phiên bản mới nhất; các Agent có được nó trong lần chạy tiếp theo của họ. Không có gì bị mất: phiên bản hiện tại vẫn còn trong lịch sử.',
    },
  },
  runWait: {
    reasons: {
      updatePending: 'Runner đang chờ cập nhật; việc mới tạm dừng',
      pruning: 'Runner đang dọn dẹp kho chung; việc mới tạm dừng',
      toolNotInstalled: 'Không có runner nào đã kết nối cài công cụ này',
      incompatible:
        'Runner đã kết nối không hỗ trợ loại việc này; cần cập nhật runner',
      restricted: 'Chính sách của runner, thư mục hoặc hạn chế biến',
      noRunnerOnline: 'Không có runner trực tuyến',
      runnersOffline: 'Runner của nó đang ngoại tuyến',
      missingFeatures: 'Không có runner hỗ trợ {{features}}',
      secretsNotAllowed:
        'Cần runner nhóm: {{variables}} chỉ dành cho runner nhóm',
      next: 'Tiếp theo để có runner miễn phí',
    },
  },
  access: {
    section: 'Agent',
    businessSection: 'Agent',
    businesses: {
      agents: {
        title: 'Agent và Skill',
        description: 'Các agent của nhóm và Skill họ dùng.',
        actions: {
          edit: {
            title: 'Thay đổi Agent và Skill',
            description:
              'Thay đổi cài đặt, Skill và biến của Agent, lưu trữ, khôi phục và xóa nó cũng như chỉnh sửa Skill. Một Agent không được cấp khả năng nào ngoài khả năng của người biên tập',
            related:
              'Thay đổi Agent và Skill (Agent họ sở hữu và Skill họ tạo ra)',
            relatedLabel: 'Agent tôi sở hữu và Skill tôi tạo',
            relatedHint: 'Agent tôi là chủ sở hữu và các Skill tôi đã tạo',
            all: 'Thay đổi Agent và Skill (tất cả)',
          },
        },
      },
    },
    settings: {
      agents: {
        agents: 'Agent',
        runners: 'Runner',
        prices: 'Mức sử dụng và giá',
        services: 'Dịch vụ mô hình',
        skills: 'Skill',
      },
    },
    keyScopes: {
      agents: {
        title: 'Agent',
        description:
          'Xem các Agent, Skill và cách chạy; thay đổi Agent và Skill, hủy và thử lại.',
      },
      runners: {
        title: 'Runner',
        description: 'Xem runner và mã thông báo đăng ký; quản lý runner.',
      },
      prices: {
        title: 'Mức sử dụng và giá',
      },
      services: {
        title: 'Dịch vụ mô hình',
        description:
          'Xem các dịch vụ mô hình và các mô hình họ cung cấp, không bao giờ xem API key của họ.',
      },
    },
  },
  me: {
    navigation: 'Agent',
    title: 'Agent',
    description:
      'Thiết lập agent cá nhân: nơi bắt đầu cuộc trò chuyện mới, môi trường bạn đã thêm và mức sử dụng trong các lần chạy.',
    defaultAgent: {
      title: 'Agent mặc định của tôi',
    },
    effort: {
      description:
        'Mức suy luận của agent trong các cuộc trò chuyện bạn bắt đầu, trừ khi bạn chọn khác trong cuộc trò chuyện. Nếu công cụ lập trình không hỗ trợ, agent dùng mức mặc định riêng.',
      default: 'Mặc định của từng agent',
    },
    runtimes: {
      title: 'Runner tôi đã thêm',
      description:
        'Môi trường cá nhân chỉ chạy công việc của bạn. Thêm môi trường trong trang Runner ở phần Cài đặt hệ thống hoặc liên hệ quản trị viên.',
      none: 'Bạn chưa thêm runner nào.',
      loadFailed: 'Không thể tải runner của bạn',
    },
  },
} as const;

export default agentsViOverrides;
