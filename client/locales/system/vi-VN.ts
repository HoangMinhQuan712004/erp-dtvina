import databaseExplorer from '../../pages/settings/database-explorer/vi-VN.js';
import settings from './settings-vi-VN.js';
import type { SystemResource } from './en-US.js';
// Relative, not `#extensions`: the server loads these words for notices, and a built app has no such imports.
import deviceApprovalViVN from '../../extensions/nocobase-device-approval/locales/vi-VN.js';

/** The Vietnamese copy of what the template ships; see `./en-US.ts`. */
const systemViVN: SystemResource = {
  databaseExplorer,
  pendingFeedback: {
    working: 'Đang xử lý…',
    longWait: 'Việc này lâu hơn bình thường. Bạn có thể tiếp tục chờ.',
  },
  taskProgress: {
    queued: 'Đang chờ bắt đầu',
    running: 'Đang chạy',
    completed: 'Đã xong',
    failed: 'Thất bại',
    canceled: 'Đã hủy',
    count: '{{processed}}/{{total}}',
    processed: 'Đã xử lý {{processed}}',
    background: 'Việc này vẫn chạy tiếp khi bạn rời trang.',
  },
  listFeedback: {
    loading: 'Đang tải',
    empty: 'Chưa có dữ liệu',
    noResults: 'Không có kết quả',
    forbidden: 'Không có quyền truy cập',
    unauthenticated: 'Phiên đăng nhập đã hết hạn',
    failed: 'Không tải được danh sách',
    refreshFailed: 'Làm mới thất bại; đang hiển thị dữ liệu cũ',
    retry: 'Thử lại',
    retrying: 'Đang thử lại…',
    clear: 'Bỏ lọc',
    signIn: 'Đăng nhập',
  },
  flowDiagram: {
    controls: 'Điều khiển sơ đồ',
    fitView: 'Vừa khung nhìn',
    fullscreen: 'Toàn màn hình',
    exitFullscreen: 'Thoát toàn màn hình',
    escapeHint: 'Nhấn Esc để thoát',
    leavesTo: 'Chuyển tới',
    arrivesFrom: 'Đến từ',
    otherRoutes: 'Luồng khác',
    minimap: 'Tổng quan sơ đồ',

    configure: 'Cấu hình',
    overview: 'Tổng quan sơ đồ',
    actualSize: 'Kích thước thật',
    states: 'Trạng thái',
    transitions: 'Chuyển tiếp',
    configurable: 'Tham số',
    current: 'Hiện tại',
    visited: 'Đã qua',
    initial: 'Ban đầu',
    final: 'Kết thúc',
    state: 'Trạng thái',
    zoomOut: 'Thu nhỏ',
    zoomIn: 'Phóng to',
    fit: 'Vừa khung nhìn',

    empty: 'Không có trạng thái nào để hiển thị.',
    loading: 'Đang dàn bố cục sơ đồ…',
    failed: 'Không dàn được bố cục sơ đồ này.',
    nodeHelp: 'Nhấn Enter hoặc phím cách để chọn một trạng thái.',
    edgeHelp: 'Nhấn Enter hoặc phím cách để chọn một chuyển tiếp.',
  },
  settings,
  'auth.preparingSession': 'Đang chuẩn bị phiên đăng nhập…',
  'auth.connectionFailed': 'Không kết nối được',
  'auth.connectionFailedDescription':
    'Chưa chuẩn bị được kết nối thời gian thực. Hãy thử lại để vào ứng dụng, hoặc đăng xuất.',

  'auth.passwordResetSuccess':
    'Mật khẩu đã được đặt lại. Hãy đăng nhập bằng mật khẩu mới.',
  'auth.requestNewResetLink': 'Yêu cầu liên kết đặt lại mới',

  // The UI Library block of the `/device` page; the keys below may reword it.
  ...deviceApprovalViVN,
  // The UI Library block of the `/inbox` page; the keys below may reword it.
  // Shared form wording overrides the defaults included by composed blocks.
  formFeedback: {
    field: 'Giá trị này không hợp lệ. Hãy kiểm tra rồi thử lại.',
    invalid: 'Hãy kiểm tra các trường được đánh dấu rồi thử lại.',
    failed: 'Không lưu được. Dữ liệu bạn nhập vẫn được giữ lại. Hãy thử lại.',
    network:
      'Không kết nối được. Kiểm tra kết nối rồi thử lại. Dữ liệu bạn nhập vẫn được giữ lại.',
    denied:
      'Quyền hiện tại của bạn không cho phép gửi biểu mẫu này. Dữ liệu bạn nhập vẫn được giữ lại.',
  },
  // The UI Library component of the header's inbox button.
  'auth.welcome': 'Chào mừng trở lại',
  'auth.loginDescription':
    'Đăng nhập bằng tên đăng nhập hoặc email cùng mật khẩu.',
  'auth.registerTitle': 'Tạo tài khoản',
  'auth.registerDescription': 'Tạo tài khoản để bắt đầu.',
  'auth.registrationAccepted': 'Đã gửi yêu cầu đăng ký',
  'auth.registrationGuidance':
    'Hãy thử đăng nhập bằng tên đăng nhập và mật khẩu vừa nhập. Nếu email này đã có tài khoản, thông tin mới sẽ không có hiệu lực; hãy đăng nhập bằng tài khoản cũ hoặc khôi phục mật khẩu. Nếu ứng dụng có hướng dẫn xác minh, hãy làm theo trước khi đăng nhập.',
  'auth.forgotTitle': 'Quên mật khẩu',
  'auth.forgotDescription':
    'Nhập email, chúng tôi sẽ gửi liên kết đặt lại nếu tài khoản tồn tại.',
  'auth.passwordResetUnavailable':
    'Chưa bật tự khôi phục mật khẩu. Hãy liên hệ quản trị viên để đặt lại mật khẩu.',
  'auth.capabilityLoadFailed':
    'Không kiểm tra được tính năng khôi phục mật khẩu đã bật hay chưa.',
  'auth.retry': 'Thử lại',
  'auth.loading': 'Đang tải',
  'auth.resetDescription': 'Chọn mật khẩu mới cho tài khoản của bạn.',
  'auth.resetTitle': 'Đặt lại mật khẩu',
  'auth.identifier': 'Tên đăng nhập hoặc email',
  'auth.password': 'Mật khẩu',
  'auth.signIn': 'Đăng nhập',
  'auth.signingIn': 'Đang đăng nhập…',
  'auth.hidePassword': 'Ẩn mật khẩu',
  'auth.showPassword': 'Hiện mật khẩu',
  'auth.forgotLink': 'Quên mật khẩu?',
  'auth.noAccount': 'Chưa có tài khoản?',
  'auth.signUp': 'Đăng ký',
  'auth.createAccount': 'Tạo tài khoản',
  'auth.creatingAccount': 'Đang tạo tài khoản…',
  'auth.name': 'Họ tên',
  'auth.username': 'Tên đăng nhập',
  'auth.email': 'Email',
  'auth.confirmPassword': 'Xác nhận mật khẩu',
  'auth.existingAccount': 'Đã có tài khoản?',
  'auth.passwordMismatch': 'Mật khẩu nhập lại không khớp.',
  'auth.resetting': 'Đang đặt lại…',
  'auth.newPassword': 'Mật khẩu mới',
  'auth.confirmNewPassword': 'Xác nhận mật khẩu mới',
  'auth.invalidResetLink':
    'Liên kết đặt lại mật khẩu này không hợp lệ hoặc đã hết hạn.',
  'auth.backToSignIn': 'Quay lại đăng nhập',
  'auth.sendResetLink': 'Gửi liên kết đặt lại',
  'auth.sending': 'Đang gửi…',
  'auth.resetSent': 'Nếu tài khoản tồn tại, liên kết đặt lại đã được gửi.',
  'auth.rememberPassword': 'Nhớ mật khẩu rồi?',
  'auth.methods': 'Phương thức đăng nhập',
  'auth.or': 'Hoặc tiếp tục với',
  'auth.continueWith': 'Tiếp tục với {provider}',
  'auth.about': 'Về ứng dụng này',
  'auth.platform': 'Nền tảng ứng dụng thuần AI',
  'auth.marketingTitleFirst': 'AI + NocoBase',
  'auth.marketingTitleSecond': 'Xây dựng hệ thống nghiệp vụ đáng tin cậy',
  'auth.marketingDescription':
    'Để AI dựng trải nghiệm trên một bộ khung giao diện linh hoạt, còn NocoBase bảo đảm dữ liệu, phân quyền và quản trị bên dưới.',
  'auth.frontend': 'Giao diện thuần AI',
  'auth.frontendDescription':
    'Tự do dựng giao diện trên một bộ khung linh hoạt.',
  'auth.foundation': 'Nền tảng NocoBase',
  'auth.foundationDescription':
    'Dữ liệu, kiểm soát truy cập và quản trị đáng tin cậy.',
  'auth.marketingFooter': 'Tự do bên trên. Vững chắc bên dưới.',
  'status.loading': 'Đang tải',
  'status.refreshing': 'Đang làm mới',
  'status.loadingPage': 'Đang tải trang',
  'status.denied': 'Không có quyền truy cập',
  'status.pageFailed': 'Không tải được trang',
  'status.retry': 'Thử lại',
  'status.reloadPage': 'Tải lại trang',
  'status.retryFailedDescription':
    'Vẫn chưa tải được. Tải lại cả trang có thể giúp được; thay đổi chưa lưu trên trang này có thể bị mất.',
  'navigation.brandHome': 'Trang chủ NocoBase',
  'navigation.brandApps': 'Ứng dụng NocoBase',
  'routeOverlay.close': 'Đóng',
  'routeOverlay.discardTitle': 'Bỏ các thay đổi?',
  'routeOverlay.discardDescription':
    'Các thay đổi của bạn chưa được lưu và sẽ bị mất.',
  'routeOverlay.keepEditing': 'Tiếp tục sửa',
  'routeOverlay.discard': 'Bỏ thay đổi',
  'status.deniedDescription': 'Bạn không có quyền truy cập {{label}}.',
  'status.routeFailedDescription':
    'Không tải được tuyến {{label}} của {{packageName}}.',
  shell: {
    basedOnTemplate: 'Dựa trên bản mẫu {{name}} v{{version}}',
    brandPartnership: 'AI + <brand>NocoBase</brand>',
    buildReliableSystems: 'Xây dựng hệ thống nghiệp vụ đáng tin cậy',
  },
  home: {
    platform: 'NocoBase · Nền tảng ứng dụng thuần AI',
    title: 'Bạn mô tả, Agent xây dựng',
    description:
      'Ứng dụng này được phát triển bằng cách trò chuyện với coding agent. Hãy nói nghiệp vụ cần gì bằng lời thường, agent sẽ viết trang, mô hình dữ liệu, API và quy trình nghiệp vụ ngay trong dự án này.',
    steps: {
      describe: {
        title: 'Mô tả nhu cầu',
        description:
          'Nói rõ ai dùng, cần lưu dữ liệu gì và muốn điều gì xảy ra.',
      },
      build: {
        title: 'Để agent xây dựng',
        description:
          'Agent đọc dự án này cùng các khả năng có sẵn, rồi viết mã.',
      },
      review: {
        title: 'Xem và tinh chỉnh',
        description:
          'Làm mới trang để dùng thử, rồi yêu cầu thay đổi theo cách tương tự.',
      },
    },
    example: {
      title: 'Thử một yêu cầu như sau',
      text: 'Xây dựng ứng dụng đơn mua hàng.\n\nMỗi đơn có số đơn, nội dung mua, người đề nghị, số tiền và trạng thái duyệt. Người đề nghị tạo đơn và chỉ xem đơn của mình; người duyệt xem mọi đơn chờ duyệt và duyệt hoặc từ chối.\nSau khi có kết quả, gửi thông báo vào hộp thư cho người đề nghị, kèm liên kết tới đơn.',
      hint: 'Dán vào Claude Code, Codex, Cursor hoặc bất kỳ coding agent nào đang mở dự án này.',
    },
    capabilitiesTitle: 'Khả năng có sẵn',
    capabilitiesDescription:
      'Agent dùng trực tiếp các khả năng này thay vì xây từ đầu. Mở một mục để lấy câu lệnh có thể sửa và sao chép.',
    viewPrompts: 'Xem câu lệnh ({{count}})',
    prompt: {
      label: 'Câu lệnh',
      hint: 'Sửa câu lệnh cho hợp với nghiệp vụ của bạn trước khi sao chép. Thay đổi không được giữ sau khi đóng hộp thoại.',
      copy: 'Sao chép',
      copiedShort: 'Đã sao chép',
      copied: 'Đã sao chép câu lệnh',
      copyFailed: 'Không sao chép được. Hãy chọn văn bản và sao chép thủ công.',
      reset: 'Khôi phục mặc định',
    },
    capabilities: {
      auth: {
        title: 'Xác thực',
        description:
          'Đăng nhập, đăng ký, đặt lại mật khẩu và đăng nhập một lần (SSO) của công ty.',
        prompts: {
          disableSignUp: {
            label: 'Tắt đăng ký',
            text: 'Ứng dụng này chỉ dành cho nhân viên công ty, mọi tài khoản do quản trị viên tạo.\nHãy tắt tự đăng ký và bỏ liên kết đăng ký khỏi trang đăng nhập.\nNhân viên hiện có vẫn phải đăng nhập được bằng tài khoản và mật khẩu cũ.\nGiữ liên kết quên mật khẩu.',
          },
          companySso: {
            label: 'SSO công ty',
            text: 'Cho nhân viên đăng nhập bằng nền tảng định danh của công ty qua OIDC.\n\nGiữ đăng nhập bằng tài khoản và mật khẩu, thêm nút "Tài khoản công ty".\nNút này mở nền tảng định danh của công ty. Đăng nhập thành công thì quay về trang chủ ứng dụng.\n\nCho phép lần đăng nhập đầu tiên tạo tài khoản ứng dụng, nhận diện theo mã người dùng ổn định của nền tảng.\nKhông tự liên kết tài khoản theo tên hoặc email trùng nhau. Tài khoản mới dùng quyền mặc định của ứng dụng.\n\nLiệt kê thông tin quản trị viên nền tảng định danh cần cung cấp và địa chỉ gọi lại họ cần đăng ký.',
          },
          apiKeys: {
            label: 'API key',
            text: 'Thêm mục "Khoá tích hợp" vào trình đơn người dùng, dùng khả năng API key có sẵn của ứng dụng.\nNhân viên chỉ quản lý các khoá do mình tạo, khi tạo thì nhập mục đích và số ngày hiệu lực.\nChỉ hiện đầy đủ khoá một lần sau khi tạo, kèm nhắc sao chép và cất giữ ngay.\nDanh sách hiện tên, một đoạn để nhận ra khoá, trạng thái, hạn dùng và lần dùng gần nhất, cho phép thu hồi sau khi xác nhận.\nKhông bao giờ hiện đầy đủ khoá trong danh sách, nhật ký hay chi tiết.',
          },
        },
      },
      dataSources: {
        title: 'Nguồn dữ liệu',
        description:
          'Chọn cơ sở dữ liệu của ứng dụng và dùng dữ liệu nghiệp vụ từ các cơ sở dữ liệu bên ngoài sẵn có.',
        prompts: {
          postgres: {
            label: 'Đổi cơ sở dữ liệu',
            text: 'Chuyển cơ sở dữ liệu của ứng dụng từ SQLite sang PostgreSQL.\nĐọc thông tin kết nối từ cấu hình chạy của máy chủ, không ghi vào mã nguồn.\nGiải thích cần cài trình điều khiển cơ sở dữ liệu nào và cần điền những cấu hình nào, đồng thời nhắc tôi rằng dữ liệu hiện có không tự động được chuyển sang.',
          },
          externalDatabase: {
            label: 'Cơ sở dữ liệu ngoài',
            text: 'Kết nối cơ sở dữ liệu tài chính sẵn có của công ty làm nguồn dữ liệu ngoài, chỉ đọc; không sửa bảng của nó.\nĐối chiếu bản ghi theo mã nhà cung cấp và thêm mục "Thanh toán" vào chi tiết nhà cung cấp, hiển thị chu kỳ thanh toán, hạn mức tín dụng và trạng thái thanh toán, có ghi rõ nguồn dữ liệu.\nThông tin liên hệ nhà cung cấp vẫn đọc từ cơ sở dữ liệu của ứng dụng, còn dữ liệu thanh toán đọc trực tiếp từ cơ sở dữ liệu ngoài, không nhập vào ứng dụng.\nĐọc thông tin đăng nhập kết nối từ cấu hình chạy của máy chủ.',
          },
        },
      },
      authorization: {
        title: 'Phân quyền',
        description:
          'Kiểm soát ai được mở trang nào, thực hiện thao tác nào và xem bản ghi nào.',
        prompts: {
          jobs: {
            label: 'Vị trí công việc',
            text: 'Tạo hai vị trí "Người đề nghị mua hàng" và "Người duyệt đơn" cho ứng dụng.\nNgười đề nghị mua hàng được vào trang đơn hàng và xem các đơn mình đề nghị.\nNgười duyệt đơn được vào trang đơn hàng, xem đơn, và duyệt hoặc từ chối các đơn đang chờ.\nChỉ quản trị viên ứng dụng được thay đổi quyền và phân công người.\nDùng khả năng phân quyền sẵn có của ứng dụng để quản trị viên có thể điều chỉnh quyền và phân người về sau.',
          },
          dataScopes: {
            label: 'Phạm vi dữ liệu',
            text: 'Người đề nghị mua hàng chỉ xem đơn của chính mình, xác định quyền sở hữu theo trường người đề nghị của đơn.\nNgười duyệt đơn xem được mọi đơn và xử lý các đơn chờ duyệt.\nQuản trị viên có thể điều chỉnh riêng phạm vi xem đơn của từng vị trí trong bộ quyền.',
          },
          restrictions: {
            label: 'Quy tắc hạn chế',
            text: 'Bình tạm thời hỗ trợ rà soát đơn mua hàng và chỉ được xem các đơn có số tiền không quá 2.000.\nThêm giới hạn số tiền cho thao tác "Xem đơn" của anh ấy, giữ nguyên vị trí công việc và phạm vi dữ liệu hiện có.\nGiới hạn áp dụng cho cả đơn của chính anh ấy lẫn đơn được chia sẻ cho anh ấy.\nQuản trị viên có thể đổi số tiền hoặc gỡ quy tắc; trước khi gỡ, hãy giải thích rằng phạm vi anh ấy nhìn thấy có thể rộng ra.',
          },
        },
      },
      workflow: {
        title: 'Quy trình',
        description:
          'Đưa hồ sơ nghiệp vụ qua từng giai đoạn, có chờ, hết hạn, thử lại và lịch sử ai đã làm gì.',
        prompts: {
          stages: {
            label: 'Giai đoạn',
            text: 'Thêm quy trình cho đơn mua hàng: Chờ duyệt → Chờ mua → Đã nhận hàng → Hoàn tất.\nNgười duyệt duyệt hoặc từ chối; từ chối thì bắt buộc nêu lý do và đơn trả về người đề nghị để sửa rồi gửi lại.\nSau khi người mua đặt hàng, đơn ở trạng thái chờ mua; xác nhận giao hàng kèm biên nhận có chữ ký thì chuyển sang Đã nhận hàng, và người đề nghị xác nhận thì hoàn tất.\nChi tiết đơn chỉ đưa ra thao tác của giai đoạn hiện tại, sửa thông thường không được đổi giai đoạn.\nKiểm tra giai đoạn và thông tin bắt buộc ở máy chủ, và không bao giờ ghi đè kết quả người khác đã gửi.',
          },
          backgroundExport: {
            label: 'Xuất chạy nền',
            text: 'Thêm trang báo cáo đơn hàng, xuất các đơn hiện có ra CSV.\nSau khi gửi, yêu cầu xuất chờ xử lý, được tạo ở chạy nền và hoàn tất kèm liên kết tải về.\nHiển thị giai đoạn hiện tại, tên tệp, số đơn đã xuất, cùng các bản ghi gửi yêu cầu và xử lý của hệ thống.\nThử lại khi tạo thất bại theo quy tắc, giữ lại thất bại cuối cùng để người phụ trách xử lý; chạy lại không được tạo trùng tệp báo cáo.\nTiến độ và kết quả vẫn xem được sau khi làm mới trang, và chỉ người được cấp quyền mới xuất được đơn.',
          },
          history: {
            label: 'Lịch sử xử lý',
            text: 'Hiển thị giai đoạn hiện tại và lịch sử xử lý trong chi tiết đơn.\nMỗi mục ghi người thực hiện, thời gian, thao tác, giai đoạn trước và sau, cùng lý do từ chối hoặc biên nhận có chữ ký nếu có.\nĐánh dấu các thao tác tự động là do hệ thống thực hiện.\nGiữ tiến độ và lịch sử sau khi làm mới trang, để xem lại toàn bộ quá trình khi đã hoàn tất.',
          },
        },
      },
      scheduler: {
        title: 'Tác vụ định kỳ',
        description:
          'Chạy công việc nghiệp vụ vào giờ đã đặt, xem lần chạy tiếp theo và kết quả.',
        prompts: {
          reminder: {
            label: 'Nhắc hằng ngày',
            text: 'Thêm "Nhắc đơn chờ duyệt" vào ứng dụng đơn hàng hiện có.\n\nVào 9 giờ sáng giờ Việt Nam mỗi ngày làm việc, tìm các đơn đang chờ duyệt, gom theo người duyệt và gửi cho mỗi người duyệt một thông báo trong ứng dụng.\nThông báo ghi số đơn chờ duyệt và dẫn tới danh sách đơn chờ duyệt. Không có đơn chờ thì không gửi.\nQuản trị viên xem được lịch và nhật ký chạy, và có thể tạm dừng hoặc tiếp tục việc nhắc.',
          },
          weeklyReport: {
            label: 'Báo cáo hằng tuần',
            text: 'Vào 8 giờ sáng giờ Việt Nam mỗi thứ Hai, tạo báo cáo tổng hợp doanh số tuần trước và thông báo cho trưởng phòng kinh doanh.\nBáo cáo gồm doanh thu, số đơn và tổng theo khu vực. Quản trị viên xem được tác vụ và nhật ký chạy.',
          },
        },
      },
      notification: {
        title: 'Thông báo',
        description:
          'Gửi tin trong ứng dụng, email hoặc tin nhắn bot nhóm khi có sự việc xảy ra.',
        prompts: {
          inApp: {
            label: 'Tin trong ứng dụng',
            text: 'Thêm chức năng duyệt đơn vào ứng dụng hiện tại và báo kết quả cho người đề nghị bằng tin trong ứng dụng.\n\nĐơn gồm số đơn, tên, người đề nghị, số tiền và trạng thái duyệt.\nNgười đề nghị xem được đơn của mình. Người duyệt xem các đơn chờ duyệt và duyệt hoặc từ chối. Nếu đã có chức năng đơn hàng và duyệt thì dùng lại.\n\nSau khi duyệt hoặc từ chối, chỉ gửi một tin trong ứng dụng cho người đề nghị của đơn đó.\nTiêu đề cho biết đơn được duyệt hay bị từ chối. Nội dung gồm số đơn, tên và kết quả duyệt.\nBấm vào tin sẽ mở chi tiết đơn tương ứng.\nKhông gửi khi đơn còn chờ duyệt. Mỗi kết quả duyệt chỉ báo một lần.\nGửi thông báo thất bại không ảnh hưởng tới kết quả duyệt đã lưu.',
          },
          email: {
            label: 'Email',
            text: 'Thêm email vào thông báo duyệt đơn hiện có, dùng kênh email đã cấu hình của ứng dụng.\n\nSau khi đơn được duyệt hoặc bị từ chối, gửi kết quả tới email trong tài khoản của người đề nghị.\nTiêu đề có số đơn, nội dung có tên đơn và kết quả.\nGiữ tin trong ứng dụng hiện có. Nếu người đề nghị chưa có email thì chỉ gửi tin trong ứng dụng.\nGửi email thất bại không được ảnh hưởng tới kết quả duyệt hay tin trong ứng dụng.',
          },
        },
      },
      mail: {
        title: 'Thư điện tử',
        description:
          'Kết nối hộp thư cá nhân, rồi đọc, trả lời và gửi email công việc.',
        prompts: {
          providers: {
            label: 'Nhà cung cấp thư',
            text: 'Cấu hình mailbox.org cho ứng dụng trong mail.providers của cấu hình máy chủ:\n- Máy chủ nhận IMAP: imap.mailbox.org, cổng 993, SSL/TLS.\n- Máy chủ gửi SMTP: smtp.mailbox.org, cổng 465, SSL/TLS.\nNgười dùng tự nhập địa chỉ email, tên đăng nhập và mật khẩu trên trang tài khoản hộp thư, và chọn ngày bắt đầu đồng bộ lần đầu; không bao giờ ghi mật khẩu hộp thư vào cấu hình hay mã nguồn.',
          },
          mailCenter: {
            label: 'Trung tâm thư',
            text: 'Ứng dụng đã có sẵn chức năng thư; hãy dùng lại, không xây mới hay cài thêm plugin.\nThêm hai trang "Trung tâm thư" và "Tài khoản hộp thư" vào thanh điều hướng, dùng trang làm việc với thư và trang tài khoản hộp thư mà chức năng thư cung cấp.\nNgười dùng kết nối hộp thư của mình, đồng bộ thư đến, đọc nội dung và tệp đính kèm, và trả lời, giữ nguyên tiêu đề và ngữ cảnh hội thoại gốc, gửi trả lời cho người gửi ban đầu.\nMỗi người chỉ làm việc với hộp thư mình đã kết nối.',
          },
          correspondence: {
            label: 'Email khách hàng',
            text: 'Thêm mục thư từ qua lại vào chi tiết khách hàng, dùng lại các thành phần đọc và soạn thư có sẵn của ứng dụng.\nHiển thị các thư có người gửi hoặc người nhận trùng với email liên hệ của khách hàng hiện tại. Nhân viên kinh doanh đọc thư, xem tệp đính kèm và trả lời bằng hộp thư mình đã kết nối.',
          },
        },
      },
      file: {
        title: 'Tệp',
        description: 'Tải tệp lên, gắn vào bản ghi, xem trước hoặc tải về.',
        prompts: {
          attachments: {
            label: 'Tệp đính kèm',
            text: 'Thêm tệp đính kèm mua hàng vào ứng dụng quản lý đơn hàng hiện có của tôi.\n\nThêm vùng đính kèm vào chi tiết đơn. Mỗi đơn có thể có nhiều tệp, gồm PDF, ảnh và DOCX.\nHiển thị tên và dung lượng tệp, kèm thao tác xem trước, tải về và gỡ.\nSau khi tải lên, cho người dùng lưu tệp đính kèm vào đơn hiện tại. Mở lại đơn vẫn thấy các tệp này.\nAi xem được đơn thì xem và tải được tệp đính kèm. Người đề nghị và người duyệt được thêm hoặc gỡ tệp.\nGỡ tệp đính kèm chỉ bỏ liên kết khỏi đơn hiện tại; giữ lại tệp.',
          },
          avatar: {
            label: 'Ảnh đại diện',
            text: 'Thêm ảnh đại diện cho mỗi nhân viên, mỗi người một ảnh.\nHỗ trợ tải lên và thay ảnh, hiển thị trong danh sách và chi tiết nhân viên.\nSau khi thay thì dùng ảnh mới, và làm mới trang vẫn hiển thị đúng.',
          },
        },
      },
      i18n: {
        title: 'Ngôn ngữ',
        description:
          'Đổi ngôn ngữ giao diện, thêm ngôn ngữ và đặt ngôn ngữ mặc định.',
        prompts: {
          addLanguage: {
            label: 'Thêm ngôn ngữ',
            text: 'Thêm tiếng Tây Ban Nha vào ứng dụng của tôi. Dịch giao diện và thông báo từ máy chủ, và thêm tiếng Tây Ban Nha vào trình đơn ngôn ngữ.',
          },
          defaultLanguage: {
            label: 'Ngôn ngữ mặc định',
            text: 'Đặt tiếng Việt làm ngôn ngữ mặc định của ứng dụng cho những người chưa chọn ngôn ngữ. Vẫn giữ tiếng Anh trong trình đơn ngôn ngữ.',
          },
        },
      },
      theme: {
        title: 'Giao diện',
        description:
          'Điều chỉnh màu sắc, phông chữ, mật độ và chuyển giữa sáng và tối.',
        prompts: {
          changeTheme: {
            label: 'Sửa giao diện',
            text: 'Sửa giao diện "Gọn": dùng màu xanh dương làm màu chính và tăng nhẹ độ bo góc. Giữ nguyên phông chữ, cỡ chữ và khoảng cách gọn hiện tại.',
          },
          newTheme: {
            label: 'Giao diện mới',
            text: 'Tạo giao diện "Rừng xanh" với màu chính là xanh lá, nền dịu, bo góc vừa phải và đổ bóng nhẹ.',
          },
        },
      },
    },
  },

  appearance: {
    title: 'Giao diện',
    mode: 'Chế độ màu',
    preset: 'Giao diện',
    light: 'Sáng',
    dark: 'Tối',
    system: 'Theo hệ thống',
    themes: { default: 'Thoáng', compact: 'Gọn' },
  },
  app: {
    title: 'NocoBase',
  },
  actions: {
    close: 'Đóng',
    save: 'Lưu',
    cancel: 'Thôi',
    confirm: 'Xác nhận',
    language: 'Ngôn ngữ',
  },
  notices: {
    serverLocaleFallback:
      'Máy chủ không hỗ trợ ngôn ngữ này, nên thông báo từ máy chủ sẽ dùng tiếng Anh.',
    languageChangeFailed: 'Chưa đổi được ngôn ngữ. Hãy thử lại.',
  },
  account: {
    signOutFailed: 'Không đăng xuất được. Hãy thử lại.',
    openMenu: 'Mở trình đơn tài khoản',
    fallback: 'Tài khoản',
    signOut: 'Đăng xuất',
    signingOut: 'Đang đăng xuất…',
  },
  navigation: {
    resources: 'Tài nguyên',
    home: 'Trang chủ',
    open: 'Mở thanh điều hướng',
    close: 'Đóng thanh điều hướng',
    expand: 'Mở rộng thanh điều hướng',
    collapse: 'Thu gọn thanh điều hướng',
    toggle: 'Mở rộng hoặc thu gọn thanh điều hướng',
    label: 'Điều hướng ứng dụng',
    description: 'Đi tới một trang của ứng dụng này.',
    breadcrumb: 'Đường dẫn',
    breadcrumbMore: 'Hiện các cấp ở giữa',
    moreActions: 'Thao tác khác',
    back: 'Quay lại',
    backTo: 'Quay lại {{label}}',
  },
  dataTable: {
    noResults: 'Không có kết quả',
    sortAscending: 'Tăng dần',
    sortDescending: 'Giảm dần',
    sort: 'Sắp xếp',
    sortBy: 'Sắp xếp theo',
    filters: 'Bộ lọc',
    filtersApplied: 'Bộ lọc · {{count}}',
    selectPage: 'Chọn tất cả trên trang này',
    hideColumn: 'Ẩn',
    view: 'Hiển thị',
    toggleColumns: 'Ẩn/hiện cột',
    selectedCount: 'Đã chọn {{selected}}/{{total}} dòng.',
    rowsPerPage: 'Số dòng mỗi trang',
    pageOf: 'Trang {{page}}/{{pageCount}}',
    firstPage: 'Tới trang đầu',
    previousPage: 'Tới trang trước',
    nextPage: 'Tới trang sau',
    lastPage: 'Tới trang cuối',
    filter: 'Lọc',
    conditionField: 'Trường',
    conditionOp: 'Điều kiện',
    conditionValue: 'Giá trị',
    addCondition: 'Thêm bộ lọc',
    removeCondition: 'Bỏ {{condition}}',
    ops: {
      eq: 'là',
      ne: 'không phải',
      contains: 'chứa',
      gte: 'ít nhất',
      lte: 'nhiều nhất',
      empty: 'để trống',
      notEmpty: 'không để trống',
    },
    resizeColumn: 'Kéo để đổi độ rộng; nhấp đúp để vừa nội dung',
  },
  datePicker: {
    placeholder: 'Chọn ngày',
    rangePlaceholder: 'Chọn khoảng ngày',
    clear: 'Xóa',
  },
};

export default systemViVN;
