/**
 * Vietnamese words for the plugin strings that the plugins ship in English (their own `vi-VN` repeats the English), written
 * once here and used as `overrides['<package>']` in `vi-VN.ts` (.agents/rules/i18n-vi.md, "A plugin's own words"). Keys are
 * the plugins' own dotted keys; `nest` turns them into the nested shape `overrides` takes. A plugin upgrade that adds keys
 * needs `node scripts/i18n/plugin-vi.mjs` again. Packages whose pages the application does not register are left out:
 * app-plugin-knowledge, app-plugin-mail, and the notification plugin's own settings page (`settingsPage: false`).
 */
/** A nested group of words, the shape `overrides` takes. */
export type Tree = { [key: string]: string | Tree };

export function nest(flat: Record<string, string>): Tree {
  const root: Tree = {};
  for (const [path, value] of Object.entries(flat)) {
    const keys = path.split('.');
    let node = root;
    for (const key of keys.slice(0, -1)) {
      node = (node[key] ??= {}) as Tree;
    }
    node[keys[keys.length - 1]] = value;
  }
  return root;
}

/** Deep merge: `over` wins where both have a leaf. */
export function merge(base: Tree, over: Tree): Tree {
  const out: Tree = { ...base };
  for (const [key, value] of Object.entries(over)) {
    const current = out[key];
    out[key] =
      value &&
      typeof value === 'object' &&
      current &&
      typeof current === 'object'
        ? merge(current, value)
        : value;
  }
  return out;
}

/** `@nocobase/app-client`: the built-in System settings and personal settings groups (it ships no vi-VN). */
export const appClient = nest({
  'settings.categories.account': 'Công ty và người dùng',
  'settings.categories.automation': 'Dùng chung',
  'settings.categories.messages': 'Thông tin liên lạc',
  'settings.categories.ai': 'AI',
  'settings.categories.data': 'Dữ liệu và tệp',
  'settings.categories.system': 'Hệ thống',
  'settings.categories.other': 'Kỹ thuật',
  'settings.personal.categories.account': 'Tài khoản',
  // Cài đặt cá nhân v4: nhóm thứ hai là Bảo mật (Kiểm tra bảo mật, Thiết bị đăng nhập, API key).
  'settings.personal.categories.integrations': 'Bảo mật',
});

export const apiKeys = nest({
  'navigation.personal': 'API key',
  'navigation.system': 'API key',
  'permissions.apiKeys': 'API key',
  'permissions.personalApiKeys': 'API key cá nhân',
  'permissions.read':
    'Mở trang (xem khoá hệ thống và khoá cá nhân của thành viên)',
  'permissions.manage': 'Quản lý khoá hệ thống',
  'permissions.create': 'Tạo API key cá nhân',
  'permissions.humanOnly':
    'Khoá không được quản lý khoá: chỉ người mới làm được.',
  'templates.readOnly': 'Chỉ xem',
  'common.sameAsMe': 'Giống tôi',
  'common.custom': 'Tuỳ chọn',
  'common.never': 'Không hết hạn',
  'common.neverUsed': 'Chưa dùng',
  'common.expired': 'Đã hết hạn',
  'common.disabled': 'Đã tắt',
  'common.daysLeft_one': 'Còn {{count}} ngày',
  'common.daysLeft_other': 'Còn {{count}} ngày',
  'common.expiresSoon_one': 'Hết hạn sau {{count}} ngày',
  'common.expiresSoon_other': 'Hết hạn sau {{count}} ngày',
  'common.createdOn': 'Tạo ngày {{date}}',
  'common.permissionsCount_one': '{{count}} quyền',
  'common.permissionsCount_other': '{{count}} quyền',
  'common.objectsCount_one': 'trên {{count}} đối tượng',
  'common.objectsCount_other': 'trên {{count}} đối tượng',
  'common.recordsLimited_one': '{{count}} bản ghi được chọn',
  'common.recordsLimited_other': '{{count}} bản ghi được chọn',
  'common.cancel': 'Huỷ',
  'common.copy': 'Sao chép',
  'common.copied': 'Đã sao chép',
  'common.copyFailed': 'Không sao chép được. Hãy chọn đoạn chữ và tự sao chép.',
  'common.loadFailed': 'Không tải được. Hãy thử lại.',
  'common.retry': 'Thử lại',
  'common.notFound': 'Khoá này không tồn tại hoặc không phải của bạn.',
  'personal.title': 'API key',
  'personal.description':
    'Khoá cá nhân gọi API với tư cách bạn và không bao giờ làm được nhiều hơn những gì bạn làm được hiện nay. Khi bạn nghỉ hoặc bị tắt tài khoản, khoá của bạn ngừng hoạt động. Với tích hợp cần sống lâu hơn bất kỳ thành viên nào, hãy nhờ quản trị viên cấp khoá hệ thống.',
  'personal.myKeys': 'Khoá của tôi',
  'personal.count_one': '{{count}} khoá',
  'personal.count_other': '{{count}} khoá',
  'personal.newKey': 'Khoá mới',
  'personal.empty': 'Bạn chưa có API key nào.',
  'personal.emptyCannotCreate':
    'Bạn chưa có API key nào, và vai trò của bạn không cho tạo khoá.',
  'personal.cannotCreate':
    'Vai trò của bạn không cho tạo khoá. Bạn vẫn xem và thu hồi được các khoá đang có.',
  'personal.columns.name': 'Tên',
  'personal.columns.scope': 'Làm được gì',
  'personal.columns.expiry': 'Hết hạn',
  'personal.columns.lastUsed': 'Dùng lần cuối',
  'personal.rotate': 'Đổi giá trị',
  'personal.revoke': 'Thu hồi',
  'personal.open': 'Mở',
  'personal.reminderSameAsMe':
    '“{{name}}” có đúng quyền của bạn: nếu bị lộ, người khác có thể hành động như bạn, kể cả với tài khoản. Hãy thu hồi trừ khi một tập lệnh nội bộ tin cậy cần nó.',
  'personal.reminderIdle':
    '“{{name}}” đã {{days}} ngày không dùng. Hãy thu hồi nếu không còn việc nào cần.',
  'personal.revokeTitle': 'Thu hồi “{{name}}”?',
  'personal.revokeDescription':
    'Mọi thứ đang dùng khoá này sẽ ngừng hoạt động ngay. Không hoàn tác được.',
  'personal.revoked': 'Đã thu hồi khoá',
  'personal.revokeFailed': 'Không thu hồi được khoá.',
  'personal.rotateTitle': 'Đổi giá trị của “{{name}}”?',
  'personal.rotateDescription':
    'Khoá nhận giá trị mới và giá trị cũ ngừng hoạt động ngay. Tên, quyền và thời hạn giữ nguyên.',
  'personal.rotateFailed': 'Không đổi được giá trị của khoá.',
  'personal.rotated': 'Giá trị mới của “{{name}}”',
  'system.title': 'API key',
  'system.description': 'Quản lý khoá hệ thống cho các tích hợp bên ngoài.',
  'system.more': 'Thao tác khác',
  'system.memberReview': 'Rà soát khoá của thành viên',
  'system.keyRules': 'Quy tắc khoá',
  'system.newKey': 'Khoá hệ thống mới',
  'system.search': 'Tìm khoá',
  'system.empty': 'Chưa có khoá hệ thống nào.',
  'system.columns.status': 'Trạng thái',
  'system.ownedBy': 'Người phụ trách: {{name}}',
  'system.noOwner': 'Chưa có người phụ trách',
  'system.managedTag': 'Do {{title}} quản lý',
  'system.statusEnabled': 'Đang bật',
  'system.enable': 'Bật',
  'system.disable': 'Tắt',
  'system.enabled': 'Đã bật khoá',
  'system.disabled': 'Đã tắt khoá',
  'system.delete': 'Xoá',
  'system.deleted': 'Đã xoá khoá',
  'system.failed': 'Không lưu được thay đổi.',
  'system.disableTitle': 'Tắt “{{name}}”?',
  'system.disableDescription':
    'Các lệnh gọi bằng khoá này sẽ lỗi ngay cho đến khi bật lại. Quyền và nhật ký hoạt động giữ nguyên.',
  'system.disableManaged':
    'Các lệnh gọi bằng khoá này sẽ lỗi ngay, và {{title}} sẽ được báo là khoá đã bị tắt.',
  'system.deleteTitle': 'Xoá “{{name}}”?',
  'system.deleteDescription':
    'Khoá, tài khoản dịch vụ và quyền của nó bị gỡ. Mọi thứ đang dùng khoá sẽ ngừng hoạt động. Không hoàn tác được.',
  'system.deleteManaged':
    'Khoá, tài khoản dịch vụ và quyền của nó bị gỡ, và {{title}} được báo. Không hoàn tác được.',
  'system.create.title': 'Khoá hệ thống mới',
  'system.create.breadcrumb': 'Khoá hệ thống mới',
  'system.create.namePlaceholder': 'Ví dụ: đồng bộ ERP',
  'system.create.descriptionPlaceholder':
    'Không bắt buộc: ai gọi khoá này và vì sao',
  'system.create.owner': 'Người phụ trách',
  'system.create.ownerHint':
    'Nhận nhắc hạn và thông báo về khoá. Khoá không hành động thay họ và vẫn chạy nếu họ nghỉ.',
  'system.create.expiryHint':
    'Hãy đổi giá trị trước khi hết hạn; đổi giá trị vẫn giữ danh tính và quyền của khoá.',
  'system.create.dataRules':
    'Bản ghi là tất cả hoặc một số được chọn: khoá hệ thống không phải thành viên, nên “của tôi” và các bản ghi tính theo một người không áp dụng. Quy tắc hạn chế vẫn áp dụng.',
  'system.created.title': 'Đã tạo khoá hệ thống',
  'system.created.identity': 'Tài khoản dịch vụ riêng của nó',
  'system.detail.breadcrumb': 'Khoá hệ thống',
  'system.detail.edit': 'Sửa',
  'system.detail.check': 'Kiểm tra quyền',
  'system.detail.permissions': 'Quyền',
  'system.detail.activity': 'Hoạt động',
  'system.detail.save': 'Lưu',
  'system.detail.saved': 'Đã lưu quyền',
  'system.detail.discard': 'Bỏ thay đổi',
  'system.detail.saveHint':
    'Thay đổi có hiệu lực ngay và được ghi vào hoạt động, kèm giá trị trước và sau.',
  'system.detail.managed':
    'Do {{title}} quản lý: quyền và việc đổi giá trị thực hiện ở đó. Ở đây bạn chỉ xem, tắt hoặc xoá được.',
  'system.detail.rotateDescription':
    'Khoá nhận giá trị mới và giá trị cũ ngừng hoạt động ngay. Danh tính, tên, quyền và hoạt động giữ nguyên.',
  'system.activity.create': 'Đã tạo',
  'system.activity.update': 'Đã sửa',
  'system.activity.permissions': 'Đã đổi quyền',
  'system.activity.rotate': 'Đã đổi giá trị',
  'system.activity.disable': 'Đã tắt',
  'system.activity.enable': 'Đã bật',
  'system.activity.delete': 'Đã xoá',
  'system.activity.adopt': 'Đã nhập vào',
  'system.activity.system': 'Hệ thống',
  'system.activity.before': 'Trước',
  'system.activity.after': 'Sau',
  'system.activity.nothing': 'Không có',
  'members.hint':
    'Khoá riêng của từng thành viên. Bạn thấy mỗi khoá làm được gì, không bao giờ thấy chính khoá, và không đổi được quyền của họ; hãy thu hồi khoá quá rộng hoặc không dùng.',
  'members.search': 'Tìm khoá hoặc thành viên',
  'members.filter': 'Hiện',
  'members.filters.all': 'Tất cả',
  'members.filters.sameAsMember': 'Giống thành viên',
  'members.filters.idle': 'Không dùng {{count}} ngày',
  'members.columns.member': 'Thành viên',
  'members.empty': 'Không có khoá nào khớp.',
  'members.previous': 'Trước',
  'members.next': 'Sau',
  'members.revokeTitle': 'Thu hồi “{{name}}” của {{member}}?',
  'members.revokeDescription':
    'Mọi thứ đang dùng khoá này sẽ ngừng hoạt động ngay, và {{member}} không khôi phục lại được. Không hoàn tác được.',
  'members.revoked': 'Đã thu hồi khoá',
  'rules.newKeysOnly':
    'Các quy tắc này áp dụng cho khoá tạo hoặc đổi giá trị từ nay; khoá hiện có giữ hạn cũ. Ai được mở trang này, quản lý khoá hệ thống hay tạo khoá cá nhân được đặt ở vai trò.',
  'rules.whoMay': 'Vai trò và quyền',
  'rules.sameAsMe.title': 'Quyền của khoá cá nhân',
  'rules.sameAsMe.description':
    'Ai có khoá như vậy có thể đăng nhập như chủ khoá. Khi tắt tuỳ chọn này, thành viên phải chọn quyền cho từng khoá cá nhân mới.',
  'rules.sameAsMe.allow': 'Cho phép thành viên tạo khoá có mọi quyền của mình',
  'rules.maxDays.title': 'Thời hạn dài nhất của khoá cá nhân',
  'rules.maxDays.description':
    'Khoá cá nhân có quyền được chọn không được sống lâu hơn.',
  'rules.defaultDays.title': 'Thời hạn mặc định của khoá cá nhân mới',
  'rules.defaultDays.description': 'Hạn ban đầu khi thành viên tạo khoá.',
  'rules.idle.title': 'Tắt khoá không dùng sau',
  'rules.idle.description':
    'Áp dụng cho khoá cá nhân và khoá hệ thống tạo hoặc đổi giá trị từ nay; khoá tạo trước giữ quy tắc cũ. Chủ khoá được báo trước một tuần.',
  'rules.idle.off': 'Tắt',
  'rules.noLimit': 'Không giới hạn',
  'rules.readOnly': 'Chỉ người quản lý khoá hệ thống mới đổi được quy tắc.',
  'rules.saved': 'Đã lưu quy tắc',
  'rules.failed': 'Không lưu được quy tắc.',
  'check.systemKey': 'Khoá hệ thống',
  'check.personalKey': 'Khoá cá nhân',
  'check.systemIdentity': 'Khoá hệ thống',
  'check.search': 'Tìm',
  'check.change': 'Đổi',
  'check.none': 'Không tìm thấy.',
  'create.title': 'Khoá cá nhân mới',
  'create.breadcrumb': 'Khoá mới',
  'create.name': 'Tên',
  'create.namePlaceholder': 'Ví dụ: đồng bộ báo cáo',
  'create.description': 'Mô tả',
  'create.descriptionPlaceholder':
    'Không bắt buộc: máy hoặc quy trình nào dùng nó',
  'create.scope': 'Quyền',
  'create.custom': 'Tuỳ chọn (khuyên dùng)',
  'create.customHint':
    'Chọn trong những gì bạn làm được hiện nay. Mặc định chọn tất cả; thu hẹp bằng mẫu, cài nhanh hoặc từng mục. Đã tạo khoá thì không đổi được quyền.',
  'create.sameAsMe': 'Giống tôi',
  'create.sameAsMeHint':
    'Đúng những gì bạn làm được, kể cả quyền bạn nhận sau này và các điểm cuối của tài khoản.',
  'create.sameAsMeOff':
    'Quản trị viên đã tắt: khoá phải nói rõ nó được làm gì.',
  'create.sameAsMeWarning':
    'Khoá có quyền giống bạn có thể lấy được phiên đăng nhập của bạn: nếu bị lộ, tài khoản bị chiếm, và khoá nhận thêm mọi quyền bạn được cấp sau này. Chỉ dùng trong tập lệnh tin cậy trên máy của bạn.',
  'create.expiry': 'Hết hạn sau',
  'create.days': '{{count}} ngày',
  'create.never': 'Không bao giờ',
  'create.neverDiscouraged': 'Không khuyên dùng khoá không hết hạn.',
  'create.maxDays': 'Quản trị viên chỉ cho tối đa {{count}} ngày.',
  'create.riskyTemplateTitle': 'Bật các quyền rủi ro cao?',
  'create.riskyTemplate':
    'Mẫu này bật {{actions}}, là các quyền rủi ro cao. Khoá bị lộ có thể làm các việc đó nhân danh bạn.',
  'create.riskyTemplateApply': 'Áp dụng mẫu',
  'create.template': 'Bắt đầu từ một mẫu…',
  'create.quick': 'Cài nhanh',
  'create.everything': 'Mọi thứ tôi làm được',
  'create.readOnly': 'Chỉ xem',
  'create.clear': 'Xoá chọn',
  'create.dataRules':
    'Khoá cuối cùng thấy bản ghi nào còn tuỳ quy tắc dữ liệu (quyền mặc định, chia sẻ và hạn chế), giống như với bạn.',
  'create.records': 'Bản ghi:',
  'create.allRecords': 'Tất cả',
  'create.selectedRecords_one': 'Đã chọn {{count}}',
  'create.selectedRecords_other': 'Đã chọn {{count}}',
  'create.noneSelected': 'Chưa chọn bản ghi nào',
  'create.pickRecords': 'Giới hạn ở một số bản ghi',
  'create.moreRecords': 'Hiện thêm',
  'create.searchRecords': 'Tìm',
  'create.noRecords': 'Không có bản ghi nào bạn chọn được.',
  'create.useAll': 'Tất cả bản ghi',
  'create.nothingSelected': 'Hãy chọn ít nhất một quyền.',
  'create.pickRequired': 'Hãy chọn bản ghi cho {{name}}.',
  'create.submit': 'Tạo khoá',
  'create.submitting': 'Đang tạo…',
  'create.failed': 'Không tạo được khoá.',
  'create.errors.API_KEY_CREATION_FORBIDDEN':
    'Vai trò của bạn không cho tạo khoá.',
  'create.errors.SAME_AS_ME_DISABLED':
    'Khoá có quyền giống bạn đã bị tắt. Hãy chọn khoá được làm gì.',
  'create.errors.KEY_SCOPE_EXCEEDS_YOURS':
    'Khoá sẽ làm được nhiều hơn những gì bạn làm được hiện nay. Hãy tải lại và chọn lại.',
  'create.errors.KEY_ACTION_HUMAN_ONLY':
    'Chỉ người mới được thực hiện một trong các thao tác này.',
  'create.errors.EXPIRY_REQUIRED': 'Hãy chọn thời điểm khoá hết hạn.',
  'create.errors.INVALID_EXPIRY': 'Hãy chọn hạn mà quản trị viên cho phép.',
  'create.errors.INVALID_NAME': 'Hãy đặt tên khoá dài tối đa 100 ký tự.',
  'create.errors.EMPTY_SCOPE': 'Hãy chọn ít nhất một quyền.',
  'create.errors.SYSTEM_KEY_SCOPE':
    'Khoá hệ thống không hành động như thành viên nào: hãy cho nó tất cả bản ghi hoặc bản ghi được chọn, không dùng bản ghi tính theo một người.',
  'create.errors.INVALID_OWNER':
    'Hãy chọn một thành viên đang hoạt động làm người phụ trách.',
  'create.errors.SYSTEM_KEY_MANAGED':
    'Khoá này được quản lý ở nơi khác: hãy đổi quyền và đổi giá trị ở đó.',
  'created.title': 'Đã tạo khoá',
  'created.onceOnly':
    'Khoá chỉ hiện đúng một lần này. Hãy sao chép ngay: rời trang là không xem lại được, chỉ đổi giá trị được.',
  'created.secret': 'Khoá',
  'created.name': 'Tên',
  'created.identity': 'Hành động như',
  'created.you': 'Bạn ({{name}})',
  'created.expires': 'Hết hạn',
  'created.example': 'Thử ngay',
  'created.done': 'Tôi đã lưu lại',
  'detail.breadcrumb': 'Khoá',
  'detail.key': 'Khoá',
  'detail.expires': 'Hết hạn',
  'detail.lastUsed': 'Dùng lần cuối',
  'detail.description': 'Mô tả',
  'detail.what': 'Làm được gì',
  'detail.sameAsMe':
    'Khoá này làm được mọi việc bạn làm được, kể cả những gì bạn được cấp sau này.',
  'detail.lapsed_one':
    '{{count}} quyền không còn hiệu lực: bạn không còn quyền đó nên khoá cũng mất. Khi bạn có lại, khoá có lại.',
  'detail.lapsed_other':
    '{{count}} quyền không còn hiệu lực: bạn không còn các quyền đó nên khoá cũng mất. Khi bạn có lại, khoá có lại.',
  'detail.fixed':
    'Quyền của khoá cá nhân không đổi được. Muốn cấp thêm, hãy tạo khoá mới và thu hồi khoá này.',
  'detail.records': 'Bản ghi: {{records}}',
});

export const authentication = nest({
  'errors.invalidOriginWithAddress':
    'Nguồn gốc này không đáng tin cậy. Hãy đặt app.publicOrigin trong config.yml thành {{origin}}, khởi động lại ứng dụng rồi thử lại.',
  'errors.INVALID_ORIGIN':
    'Nguồn gốc này không đáng tin cậy. Hãy kiểm tra app.publicOrigin trong config.yml, khởi động lại ứng dụng rồi thử lại.',
  'errors.FAILED_TO_UNLINK_LAST_ACCOUNT':
    'Bạn không thể huỷ liên kết cách đăng nhập duy nhất của mình.',
  'settings.title': 'Xác thực',
  'settings.navigationDescription':
    'Cách mọi người đăng nhập, đăng ký, lấy lại mật khẩu và giữ phiên đăng nhập.',
  'settings.description':
    'Ai đăng nhập được và bằng cách nào, có cho tự đăng ký không, lấy lại mật khẩu ra sao và phiên đăng nhập kéo dài bao lâu. Các thiết lập này nằm trong cấu hình ứng dụng và có hiệu lực khi triển khai; trang này hiện giá trị đang áp dụng, nguồn của từng giá trị và những gì cần chú ý. Mỗi phần giải thích cách đổi.',
  'settings.loadFailed': 'Không tải được cài đặt xác thực.',
  'settings.retry': 'Thử lại',
  'settings.howToChange': 'Cách đổi',
  'settings.howToChangeNote':
    'Hãy triển khai lại hoặc khởi động lại ứng dụng sau khi đổi. Trang này không lưu gì.',
  'settings.yes': 'Có',
  'settings.no': 'Không',
  'settings.status.enabled': 'Bật',
  'settings.source.env': 'Biến môi trường',
  'settings.source.file': 'config.yml',
  'settings.source.code': 'Mã nguồn',
  'settings.source.default': 'Mặc định',
  'settings.columns.value': 'Giá trị hiện tại',
  'settings.columns.source': 'Nguồn',
  'settings.columns.method': 'Cách đăng nhập',
  'settings.columns.config': 'Cấu hình',
  'settings.columns.status': 'Trạng thái',
  'settings.duration.days_one': '{{count}} ngày',
  'settings.duration.days_other': '{{count}} ngày',
  'settings.duration.hours_one': '{{count}} giờ',
  'settings.duration.hours_other': '{{count}} giờ',
  'settings.duration.minutes_one': '{{count}} phút',
  'settings.duration.minutes_other': '{{count}} phút',
  'settings.duration.seconds_one': '{{count}} giây',
  'settings.duration.seconds_other': '{{count}} giây',
  'settings.tabs.methods': 'Cách đăng nhập',
  'settings.tabs.registration': 'Đăng ký',
  'settings.tabs.password': 'Mật khẩu và khôi phục',
  'settings.tabs.session': 'Phiên và bảo mật',
  'settings.issues.title_one': '{{count}} mục cần chú ý',
  'settings.issues.title_other': '{{count}} mục cần chú ý',
  'settings.issues.passwordResetUnavailable':
    'Khôi phục mật khẩu đang tắt: ai quên mật khẩu phải nhờ quản trị viên đặt lại.',
  'settings.issues.publicOriginMissing':
    'Chưa đặt app.publicOrigin: không dựng được liên kết trong email và địa chỉ gọi lại của đăng nhập bên thứ ba.',
  'settings.issues.registrationFeedback':
    'Đăng ký bằng email đã có tài khoản thì người dùng không được chỉ dẫn gì. Hãy bật đăng nhập sau khi đăng ký, xác minh email hoặc thông báo người dùng đã có.',
  'settings.issues.view': 'Xem',
  'settings.status.notConfigured': 'Chưa cấu hình',
  'settings.methods.details': 'Chi tiết',
  'settings.methods.howToEnable': 'Cách bật',
  'settings.methods.noteRedeploy':
    'Bật một cách đăng nhập nghĩa là đổi mã hoặc cấu hình rồi triển khai lại; cách cần bảng mới (xác thực hai yếu tố, khoá truy cập) còn cần một migration cơ sở dữ liệu. Trang này không lưu gì.',
  'settings.methods.noteUsers':
    'Tắt người dùng, đặt lại mật khẩu hoặc đăng xuất họ khỏi mọi nơi từ trang chi tiết ở mục Người dùng.',
  'settings.methods.password.title': 'Mật khẩu',
  'settings.methods.password.descriptionEmail': 'Email và mật khẩu',
  'settings.methods.password.description':
    'Email hoặc tên đăng nhập và mật khẩu',
  'settings.methods.device.title': 'Đăng nhập bằng dòng lệnh',
  'settings.methods.device.description':
    'Duyệt đăng nhập của công cụ dòng lệnh ngay trên trình duyệt (/device)',
  'settings.methods.apiKey.title': 'API key',
  'settings.methods.apiKey.description':
    'Chương trình gọi API mà không qua trang đăng nhập',
  'settings.methods.sso.title': 'Đăng nhập một lần (OIDC)',
  'settings.methods.sso.description':
    'Feishu, DingTalk, WeCom, Okta, Microsoft Entra ID và nhiều nơi khác',
  'settings.methods.social.title': 'Tài khoản mạng xã hội',
  'settings.methods.social.description':
    'Google, GitHub, Microsoft và nhiều nơi khác',
  'settings.methods.twoFactor.title': 'Xác thực hai yếu tố',
  'settings.methods.twoFactor.description':
    'Nhập mã dùng một lần sau khi nhập mật khẩu',
  'settings.methods.passkey.title': 'Khoá truy cập',
  'settings.methods.passkey.description':
    'Đăng nhập bằng vân tay, khuôn mặt hoặc khoá bảo mật',
  'settings.signInPage.title': 'Trang đăng nhập hiện gì',
  'settings.signInPage.password': 'Email hoặc tên đăng nhập và mật khẩu',
  'settings.signInPage.signUp': 'Chưa có tài khoản? Đăng ký',
  'settings.signInPage.forgotPassword': 'Quên mật khẩu',
  'settings.signInPage.providers': 'Đăng nhập bằng {{names}}',
  'settings.signInPage.noProviders': 'Nút đăng nhập bên thứ ba',
  'settings.signInPage.noButton':
    'đã cấu hình, không có nút trên trang đăng nhập',
  'settings.signInPage.hidden': 'không hiện',
  'settings.registration.title': 'Tự đăng ký',
  'settings.registration.selfSignUp': 'Mọi người tự đăng ký được',
  'settings.registration.selfSignUpHint':
    'Trang đăng nhập hiện “Chưa có tài khoản? Đăng ký”.',
  'settings.registration.allowed': 'Cho phép',
  'settings.registration.notAllowed': 'Không cho phép',
  'settings.registration.autoSignIn': 'Đăng nhập ngay sau khi đăng ký',
  'settings.registration.requireEmailVerification': 'Xác minh email',
  'settings.registration.requireEmailVerificationHint':
    'Khi bật cần có bộ gửi thư.',
  'settings.registration.required': 'Bắt buộc',
  'settings.registration.notRequired': 'Không bắt buộc',
  'settings.registration.invite': 'Lời mời',
  'settings.registration.inviteAction': 'Mời ở mục Người dùng',
  'settings.registration.inviteDescription':
    'Khi tắt tự đăng ký, thành viên mới vào qua liên kết mời gửi từ mục Người dùng.',
  'settings.registration.noteDisable':
    'Tắt đăng ký sẽ ẩn lối vào và máy chủ từ chối đăng ký; có thể bật lại sau.',
  'settings.registration.noteFeedback':
    'Nếu không đăng nhập sau khi đăng ký hoặc xác minh email, đăng ký bằng email đã có tài khoản sẽ không báo gì cho người dùng; mục này được cảnh báo ở trên.',
  'settings.password.title': 'Quy tắc mật khẩu',
  'settings.password.length': 'Độ dài',
  'settings.password.lengthValue': '{{min}}–{{max}} ký tự',
  'settings.password.username': 'Tên đăng nhập',
  'settings.password.usernameValue':
    '{{min}}–{{max}} chữ cái, chữ số, dấu gạch dưới hoặc dấu chấm, không phân biệt hoa thường',
  'settings.reset.title': 'Quên mật khẩu (khôi phục qua email)',
  'settings.reset.off': 'Tắt',
  'settings.reset.custom':
    'Ứng dụng gửi email đặt lại mật khẩu bằng hàm sendResetPassword của riêng nó, và hàm này được ưu tiên hơn các kiểm tra bên dưới.',
  'settings.reset.enabled': 'Khôi phục mật khẩu đang bật',
  'settings.reset.notSet': 'chưa đặt',
  'settings.reset.sender': 'Bộ gửi thư',
  'settings.reset.senderMailer': 'Dùng bộ gửi {{name}}',
  'settings.reset.senderInline': 'Dùng auth.email ({{provider}})',
  'settings.reset.sender_legacyChannel': 'Dùng kênh thông báo cũ',
  'settings.reset.sender_custom': 'Hàm riêng của ứng dụng',
  'settings.reset.sender_none': 'Chưa cấu hình bộ gửi thư',
  'settings.reset.publicOrigin': 'Địa chỉ công khai của ứng dụng',
  'settings.reset.publicOriginMissing':
    'chưa đặt, nên không dựng được liên kết đặt lại',
  'settings.reset.availableNote':
    'Trang đăng nhập hiện “Quên mật khẩu”, và mọi người đặt lại mật khẩu từ liên kết trong email.',
  'settings.reset.unavailableNote':
    'Chỉ khi đủ cả ba điều kiện, trang đăng nhập mới hiện “Quên mật khẩu”. Trước đó, ai quên mật khẩu phải nhờ quản trị viên đặt lại ở mục Người dùng.',
  'settings.reset.noteRateLimit':
    'Email đặt lại bị giới hạn tốc độ theo địa chỉ email và địa chỉ IP; trang trả lời giống nhau dù email có tồn tại hay không.',
  'settings.reset.noteSessions':
    'Khi quản trị viên đặt lại mật khẩu hoặc một người tự đổi, người đó bị đăng xuất khỏi các thiết bị khác.',
  'settings.session.title': 'Phiên đăng nhập',
  'settings.session.expiresIn': 'Giữ đăng nhập trong',
  'settings.session.expiresInHint': 'Tự gia hạn khi đang dùng.',
  'settings.session.updateAge': 'Gia hạn',
  'settings.session.updateAgeValue': 'Nhiều nhất một lần mỗi {{duration}}',
  'settings.session.storage': 'Lưu ở',
  'settings.session.storageHint':
    'Quản trị viên đăng xuất một người khỏi mọi nơi được từ trang chi tiết ở mục Người dùng.',
  'settings.session.storage_database': 'Cơ sở dữ liệu',
  'settings.session.storage_cache': 'Chỉ bộ nhớ đệm',
  'settings.session.cookieCache': 'Bộ nhớ đệm cookie',
  'settings.session.cookieCacheHint':
    'Khi bật, thiết bị đã bị đăng xuất vẫn đăng nhập cho đến khi phiên trong bộ nhớ đệm hết hạn.',
  'settings.session.cookie': 'Cookie',
  'settings.session.httpsOnly': 'Chỉ HTTPS',
  'settings.session.httpAndHttps': 'HTTP và HTTPS',
  'settings.security.title': 'Bảo mật',
  'settings.security.signingKeys': 'Khoá ký',
  'settings.security.signingKeysHint':
    'Hãy xoay vòng trong phần bí mật của ứng dụng; gỡ một phiên bản cũ sẽ đăng xuất mọi người.',
  'settings.security.keys_authSecret':
    'Một auth.secret duy nhất, không có phiên bản',
  'settings.security.keys_authSecrets_one':
    'Đặt trong auth.secrets, hiện tại v{{version}}, giữ {{count}} phiên bản cũ',
  'settings.security.keys_authSecrets_other':
    'Đặt trong auth.secrets, hiện tại v{{version}}, giữ {{count}} phiên bản cũ',
  'settings.security.keys_secretsKeys_one':
    'Suy ra từ secrets.keys, hiện tại v{{version}}, giữ {{count}} phiên bản cũ',
  'settings.security.keys_secretsKeys_other':
    'Suy ra từ secrets.keys, hiện tại v{{version}}, giữ {{count}} phiên bản cũ',
  'settings.security.oauthTokens': 'Token của bên thứ ba',
  'settings.security.encrypted': 'Lưu đã mã hoá',
  'settings.security.notEncrypted': 'Lưu không mã hoá',
  'settings.security.rateLimit': 'Giới hạn tốc độ đăng nhập',
  'settings.security.rateLimitOn': 'Bật, tối đa {{max}} yêu cầu mỗi {{window}}',
  'settings.security.rateLimitOff': 'Tắt',
  'settings.security.keysNote':
    'Khoá ký được quản lý trong phần bí mật của ứng dụng và không bao giờ hiện ở đây. Hãy triển khai lại hoặc khởi động lại sau khi đổi.',
  'settings.blocked.title': 'Tài khoản không đăng nhập được',
  'settings.blocked.disabled': 'Người dùng đã tắt',
  'settings.blocked.disabledDescription':
    'Đăng nhập sẽ báo tài khoản đã bị tắt; các thiết bị đang đăng nhập bị đăng xuất và các kết nối realtime bị đóng.',
  'settings.blocked.service': 'Tài khoản dịch vụ',
  'settings.blocked.serviceDescription':
    'Danh tính đứng sau các API key hệ thống; chúng chỉ gọi API bằng khoá và không đăng nhập được bằng mật khẩu hay đăng nhập một lần.',
  'guide.handOver': 'Giao cho agent',
  'guide.promptHint':
    'Được điền từ cấu hình của ứng dụng này; hãy sửa trước khi sao chép nếu cần.',
  'guide.publicOriginMissing':
    'Chưa đặt app.publicOrigin nên prompt dùng địa chỉ bạn đang duyệt ({{origin}}). Hãy xác nhận đó là địa chỉ công khai.',
  'guide.notes': 'Ghi chú',
  'guide.after': 'Sau khi triển khai',
  'guide.twoFactor.title': 'Bật xác thực hai yếu tố',
  'guide.twoFactor.description':
    'Khi đã bật, mọi người cài ứng dụng xác thực trong Tài khoản và bảo mật, và sau mật khẩu họ nhập mã 6 chữ số. Việc này cần đổi mã, một migration cơ sở dữ liệu và triển khai lại: hãy đưa prompt bên dưới cho agent lập trình của bạn (Claude Code, Codex và tương tự, trong kho mã của ứng dụng). Trang này không lưu gì.',
  'guide.twoFactor.note1':
    'Không ai bị ép dùng: mỗi người tự cài cho mình trong Tài khoản và bảo mật.',
  'guide.twoFactor.after':
    'Ở Cách đăng nhập, dòng này hiện Bật, và Tài khoản và bảo mật có thêm phần Xác thực hai yếu tố.',
  'guide.passkey.title': 'Bật khoá truy cập',
  'guide.passkey.description':
    'Khi đã bật, mọi người thêm khoá truy cập (vân tay, khuôn mặt hoặc khoá bảo mật) trong Tài khoản và bảo mật, và trang đăng nhập có “Đăng nhập bằng khoá truy cập”. Việc này cần đổi mã, một migration cơ sở dữ liệu và triển khai lại: hãy đưa prompt bên dưới cho agent lập trình của bạn (Claude Code, Codex và tương tự, trong kho mã của ứng dụng). Trang này không lưu gì.',
  'guide.passkey.note1':
    'Khoá truy cập chỉ chạy qua HTTPS (trừ máy cục bộ); nếu không trình duyệt từ chối.',
  'guide.passkey.note2':
    'Đổi tên miền sau khi triển khai sẽ làm mọi khoá truy cập đã thêm mất hiệu lực.',
  'guide.passkey.after':
    'Ở Cách đăng nhập, dòng này hiện Bật, trang đăng nhập có “Đăng nhập bằng khoá truy cập”, và Tài khoản và bảo mật có thêm phần Khoá truy cập.',
  'prompt.title': 'Prompt',
  'prompt.copy': 'Sao chép prompt',
  'prompt.label': 'Prompt cho agent lập trình của bạn',
  'prompt.followSignIn':
    'Làm theo tài liệu “Adding sign-in methods” của Skill nocobase-app-plugin-authentication:',
  'prompt.followPlugin':
    'Làm theo tài liệu “Enabling an official Better Auth plugin” của Skill nocobase-app-plugin-authentication:',
  'prompt.discoveryUnknown':
    '(địa chỉ OIDC discovery mà {{name}} công bố, kết thúc bằng /.well-known/openid-configuration)',
  'prompt.sso.intro':
    'Bật đăng nhập một lần với {{name}} trong ứng dụng NocoBase này (Better Auth genericOAuth, OIDC).',
  'prompt.sso.add':
    'Trong server/config/auth.ts, thêm genericOAuth từ better-auth/plugins vào danh sách plugin, giữ nguyên các plugin đang có, với providerId {{id}} và discoveryUrl {{discovery}}. Đọc clientId và clientSecret từ biến môi trường {{prefix}}_CLIENT_ID và {{prefix}}_CLIENT_SECRET; không bao giờ ghi chúng vào mã. Trình duyệt không cần plugin client: đăng nhập và liên kết đi qua signIn.social và linkSocial.',
  'prompt.application': 'Ứng dụng là {{appName}}, truy cập tại {{origin}}.',
  'prompt.oauth.intro':
    'Bật đăng nhập bằng {{name}} trong ứng dụng NocoBase này. {{name}} không nằm trong các nhà cung cấp mạng xã hội có sẵn của Better Auth, nên hãy kết nối bằng plugin OAuth chung (genericOAuth, OAuth 2.0 hoặc OIDC) thay cho socialProviders, vốn chỉ nhận các id có sẵn.',
  'prompt.oauth.add':
    'Trong server/config/auth.ts, thêm genericOAuth từ better-auth/plugins vào danh sách plugin, giữ nguyên các plugin đang có, với providerId {{id}}. Nếu {{name}} công bố OIDC discovery, đặt discoveryUrl của nó và không đặt accountSubject: Better Auth lấy id tài khoản từ claim sub. Nếu không, đặt authorizationUrl, tokenUrl và userInfoUrl theo tài liệu của {{name}}: Better Auth sẽ đọc id tài khoản từ trường id của thông tin người dùng, và chỉ khi {{name}} gọi id tài khoản ổn định bằng tên khác, chẳng hạn user_id, mới thêm accountSubject đọc trường đó, ví dụ ({ profile }) => String(profile.user_id). Chỉ dùng mapProfileToUser cho dữ liệu hồ sơ như email, tên và ảnh. Đọc clientId và clientSecret từ biến môi trường {{prefix}}_CLIENT_ID và {{prefix}}_CLIENT_SECRET; không bao giờ ghi chúng vào mã. Trình duyệt không cần plugin client: đăng nhập và liên kết đi qua signIn.social và linkSocial.',
  'prompt.social.intro':
    'Bật đăng nhập bằng {{name}} trong ứng dụng NocoBase này (Better Auth socialProviders.{{id}}).',
  'prompt.social.add':
    'Trong server/config/auth.ts, thêm {{id}} vào socialProviders. Đọc clientId và clientSecret từ biến môi trường {{prefix}}_CLIENT_ID và {{prefix}}_CLIENT_SECRET; không bao giờ ghi chúng vào mã.',
  'prompt.firstSignIn.create':
    'Lần đăng nhập đầu: tự tạo tài khoản, với các vai trò giống tự đăng ký (disableSignUp: false).',
  'prompt.firstSignIn.existing':
    'Lần đăng nhập đầu: chỉ tài khoản đã có (disableSignUp: true). Mọi người được mời ở mục Người dùng trước và liên kết {{name}} trong Tài khoản và bảo mật trước khi đăng nhập bằng nó.',
  'prompt.matching':
    'Ghép tài khoản theo danh tính của nhà cung cấp (issuer + subject) và không bao giờ gộp vào người dùng đã có theo email: đặt account.accountLinking.disableImplicitLinking: true.',
  'prompt.callback':
    'Địa chỉ gọi lại là {{callback}}. Hãy bảo đảm app.publicOrigin là {{origin}}.',
  'prompt.checkProvider':
    'Kiểm tra trang đăng nhập hiện “Đăng nhập bằng {{name}}” (cũng đặt tên nhà cung cấp trong authentication({ signInButtons })) và Tài khoản và bảo mật liên kết, huỷ liên kết được {{name}}.',
  'prompt.testsProvider':
    'Thêm một test cho luồng đăng nhập và chạy lint, typecheck, test và build. Không cần migration cơ sở dữ liệu.',
  'prompt.configIntro': 'Cấu hình để bắt đầu:',
  'prompt.doneProvider':
    'Khi xong, hãy cho tôi biết bạn đã sửa những tệp nào và khi triển khai phải đặt những biến môi trường nào.',
  'prompt.twoFactor.intro':
    'Bật xác thực hai yếu tố trong ứng dụng NocoBase này (plugin chính thức twoFactor của Better Auth).',
  'prompt.twoFactor.add':
    'Trong server/config/auth.ts, thêm twoFactor({ issuer: {{appName}} }) từ better-auth/plugins vào danh sách plugin, và trong client/config/auth.ts thêm twoFactorClient() từ better-auth/client/plugins, giữ nguyên các plugin đang có.',
  'prompt.twoFactor.migration':
    'Thêm một migration trong database/main/migrations/ theo schema twoFactor của phiên bản better-auth đã cài (Skill có sẵn bản cho 1.7.21): tạo bảng twoFactor và thêm twoFactorEnabled vào user, kèm down. Không chạy migrate hay tạo schema của chính better-auth.',
  'prompt.twoFactor.account':
    'Thêm phần Xác thực hai yếu tố vào Tài khoản và bảo mật (mở rộng trang hoặc thay bằng authentication({ accountSecurityComponentLoader })): mọi người bật bằng mật khẩu, quét mã bằng ứng dụng xác thực, xác minh, giữ mã dự phòng và tắt lại được. Với mọi người nó vẫn là tuỳ chọn.',
  'prompt.twoFactor.signIn':
    'Ở trang đăng nhập, khi đăng nhập trả về twoFactorRedirect, hỏi mã và hoàn tất bằng twoFactor.verifyTotp, hoặc twoFactor.verifyBackupCode cho mã dự phòng.',
  'prompt.twoFactor.tests':
    'Xác nhận Tài khoản và bảo mật có phần Xác thực hai yếu tố. Thêm test migration và test luồng đăng nhập, rồi chạy lint, typecheck, test và build.',
  'prompt.passkey.intro':
    'Bật khoá truy cập (passkey) trong ứng dụng NocoBase này (plugin chính thức passkey của Better Auth, từ gói @better-auth/passkey).',
  'prompt.passkey.add':
    "Cài @better-auth/passkey cùng phiên bản với better-auth. Trong server/config/auth.ts, thêm passkey từ @better-auth/passkey vào danh sách plugin với rpName {{appName}}, đọc rpID (tên máy) và origin từ app.publicOrigin thay vì ghi cứng; địa chỉ công khai là {{origin}}, nên hãy đặt app.publicOrigin bằng nó. Truyền schema: { passkey: { fields: { credentialID: 'credentialId' } } }, vì tên cột snake_case không viết lại được credentialID. Trong client/config/auth.ts, thêm passkeyClient từ @better-auth/passkey/client, giữ nguyên các plugin đang có.",
  'prompt.passkey.migration':
    'Thêm một migration trong database/main/migrations/ theo schema passkey của phiên bản đã cài (Skill có sẵn bản cho 1.7.21), lưu credentialID thành credentialId: tạo bảng passkey, kèm down. Không chạy migrate hay tạo schema của chính better-auth.',
  'prompt.passkey.account':
    'Thêm phần Khoá truy cập vào Tài khoản và bảo mật (mở rộng trang hoặc thay bằng authentication({ accountSecurityComponentLoader })) để mọi người thêm, đổi tên và xoá khoá truy cập của mình.',
  'prompt.passkey.signIn':
    'Thêm “Đăng nhập bằng khoá truy cập” vào trang đăng nhập (signIn.passkey).',
  'prompt.passkey.tests':
    'Xác nhận Tài khoản và bảo mật có phần Khoá truy cập và trang đăng nhập có nút khoá truy cập. Thêm test migration và chạy lint, typecheck, test và build.',
  'prompt.doneMethod':
    'Khi xong, hãy cho tôi biết bạn đã sửa những tệp nào và cần lưu ý gì khi triển khai.',
  'sso.breadcrumb': 'Bật đăng nhập một lần hoặc đăng nhập mạng xã hội',
  'sso.title': 'Bật đăng nhập một lần (OIDC)',
  'sso.socialTitle': 'Bật đăng nhập mạng xã hội',
  'sso.description':
    'Hãy tạo một ứng dụng ở nhà cung cấp danh tính, rồi đưa prompt bên dưới cho agent lập trình của bạn (Claude Code, Codex và tương tự, trong kho mã của ứng dụng). Khoá bí mật của ứng dụng nằm trong biến môi trường của bản triển khai và không bao giờ nhập ở đây. Trang này không lưu gì.',
  'sso.provider': 'Nhà cung cấp danh tính',
  'sso.other': 'Khác',
  'sso.id': 'Mã định danh',
  'sso.idLocked':
    'Id của riêng Better Auth cho {{name}}, mà socialProviders yêu cầu. Với nhà cung cấp khác, hãy chọn Khác.',
  'sso.idHint':
    'Là một phần của địa chỉ gọi lại. Không đổi sau khi triển khai, nếu không các tài khoản đã liên kết sẽ ngừng hoạt động.',
  'sso.createApp': '1. Tạo ứng dụng ở {{name}}',
  'sso.copy': 'Sao chép',
  'sso.copied': 'Đã sao chép',
  'sso.callbackHint':
    'Nhập địa chỉ gọi lại này làm địa chỉ chuyển hướng trong trang quản trị nhà phát triển của {{name}}, và ghi lại ID khách và khoá bí mật của ứng dụng.',
  'sso.publicOriginMissing':
    'Chưa đặt app.publicOrigin nên địa chỉ gọi lại dùng địa chỉ bạn đang duyệt. Hãy xác nhận đó là địa chỉ công khai.',
  'sso.firstSignIn': '2. Lần đăng nhập đầu',
  'sso.create': 'Tự tạo tài khoản',
  'sso.createHint':
    'Lần đăng nhập đầu bằng {{name}} tạo một người dùng mới, với các vai trò giống tự đăng ký.',
  'sso.existing': 'Chỉ tài khoản đã có',
  'sso.existingHint':
    'Mời mọi người ở mục Người dùng trước; họ liên kết {{name}} trong Tài khoản và bảo mật rồi mới đăng nhập bằng nó.',
  'sso.handOver': '3. Giao cho agent',
  'sso.promptHint':
    'Thay đổi theo các lựa chọn ở trên; hãy sửa trước khi sao chép nếu cần.',
  'sso.deploy': '4. Triển khai',
  'sso.deployDescription':
    'Đặt {{prefix}}_CLIENT_ID và {{prefix}}_CLIENT_SECRET trong bản triển khai rồi triển khai lại. Ở Cách đăng nhập, dòng này hiện Bật, và trang đăng nhập có “Đăng nhập bằng {{name}}”.',
  'sso.back': 'Quay lại',
  'account.title': 'Tài khoản và bảo mật',
  'account.navigationDescription':
    'Thông tin đăng nhập, mật khẩu và các thiết bị của bạn.',
  'account.description':
    'Thông tin đăng nhập, mật khẩu và các thiết bị bạn đang đăng nhập. Thay đổi ở đây chỉ ảnh hưởng đến bạn.',
  'account.cancel': 'Huỷ',
  'account.save': 'Lưu',
  'account.failed': 'Có lỗi xảy ra. Hãy thử lại.',
  'account.signIn.title': 'Thông tin đăng nhập',
  'account.signIn.username': 'Tên đăng nhập',
  'account.signIn.email': 'Email',
  'account.signIn.contactAdmin':
    'Hãy nhờ quản trị viên đổi tên đăng nhập hoặc email của bạn.',
  'account.password.title': 'Mật khẩu',
  'account.password.changedAt': 'Đổi lần cuối {{date}}',
  'account.password.change': 'Đổi mật khẩu',
  'account.password.none':
    'Bạn đăng nhập không cần mật khẩu, qua một tài khoản đã liên kết.',
  'account.password.mismatch': 'Hai mật khẩu mới không khớp.',
  'account.password.changed': 'Đã đổi mật khẩu',
  'account.password.current': 'Mật khẩu hiện tại',
  'account.password.new': 'Mật khẩu mới',
  'account.password.confirm': 'Nhập lại mật khẩu mới',
  'account.password.revokeOthers': 'Đăng xuất khỏi các thiết bị khác',
  'account.password.revokeOthersCount_one':
    'Đăng xuất khỏi các thiết bị khác ({{count}})',
  'account.password.revokeOthersCount_other':
    'Đăng xuất khỏi các thiết bị khác ({{count}})',
  'account.devices.title': 'Thiết bị đang đăng nhập',
  'account.devices.count_one': '{{count}} thiết bị',
  'account.devices.count_other': '{{count}} thiết bị',
  'account.devices.signOutOthers': 'Đăng xuất khỏi mọi thiết bị khác',
  'account.devices.signedOutOthers': 'Đã đăng xuất khỏi mọi thiết bị khác',
  'account.devices.commandLine': '{{client}} · dòng lệnh',
  'account.devices.unknown': 'Thiết bị không rõ',
  'account.devices.noAddress': 'Không rõ địa chỉ',
  'account.devices.current': 'Thiết bị này',
  'account.devices.lastUsed': 'Dùng lần cuối {{date}}',
  'account.devices.signOut': 'Đăng xuất',
  'account.devices.signedOut': 'Đã đăng xuất thiết bị',
  'account.devices.note':
    'Công cụ dòng lệnh được duyệt qua /device cũng hiện ở đây; đăng xuất một công cụ là thu hồi phiên đăng nhập của nó. API key không được liệt kê ở đây.',
  'account.linked.title': 'Tài khoản đã liên kết',
  'account.linked.description':
    'Tài khoản đăng nhập một lần và tài khoản mạng xã hội bạn đăng nhập được',
  'account.linked.linkedAs': 'Đã liên kết · {{id}}',
  'account.linked.notLinked': 'Chưa liên kết',
  'account.linked.link': 'Liên kết',
  'account.linked.unlink': 'Huỷ liên kết',
  'account.linked.unlinked': 'Đã huỷ liên kết tài khoản',
  'account.linked.lastMethod':
    'Bạn không thể huỷ liên kết cách đăng nhập duy nhất của mình.',
});

/** The notification plugin keeps its preferences page (`settingsPage: false` only drops its settings module). */
export const notification = nest({
  'templates.channelTypes.email': 'Email',
  'common.close': 'Đóng',
  'common.cancel': 'Huỷ',
  'nav.notificationsDescription': 'Kênh, loại thông báo và nhật ký gửi.',
  'nav.preferencesDescription': 'Chọn cách bạn nhận từng loại thông báo.',
  'settings.loading': 'Đang tải…',
  'settings.retryLoad': 'Thử lại',
  'settings.errors.forbidden': 'Bạn không có quyền xem cài đặt thông báo.',
  'settings.errors.notFound': 'Mục này không còn tồn tại.',
  'settings.errors.failed': 'Không tải được. Hãy kiểm tra kết nối và thử lại.',
  'kinds.policies.required': 'Luôn gửi',
  'kinds.policies.on': 'Mặc định bật',
  'kinds.policies.off': 'Mặc định tắt',
  'kinds.adjustable': 'Mọi người đổi được: {{channels}}',
  'kinds.notAdjustable': 'Mọi người không đổi được',
  'kinds.sentDirectly': 'Gửi thẳng tới các kênh đã cấu hình',
  'kinds.sentLast7Days': 'Đã gửi {{count}} trong 7 ngày',
  'kinds.policyTitle': 'Chính sách kênh',
  'kinds.personCanChange': 'mỗi người tự đổi được',
  'channelTypes.in-app': 'Tin nhắn trong ứng dụng',
  'channelTypes.email': 'Email',
  'channelTypes.web-push': 'Thông báo đẩy trên trình duyệt',
  'channelTypes.sms': 'SMS',
  'channelTypes.im': 'Trò chuyện nhóm',
  'preferences.description':
    'Chọn nơi bạn nhận từng loại thông báo. Thay đổi được lưu tự động.',
  'preferences.notification': 'Thông báo',
  'preferences.required': 'Luôn gửi',
  'preferences.requiredHint': 'Kênh bắt buộc do chính sách thông báo đặt.',
  'preferences.emailHint': 'Email gửi đến địa chỉ email tài khoản của bạn.',
  'preferences.pushHint':
    'Thông báo đẩy trên trình duyệt đến các thiết bị bạn đã bật bên dưới.',
  'preferences.empty': 'Chưa có thông báo nào để bạn chọn.',
  'preferences.saveFailed': 'Không lưu được lựa chọn của bạn.',
});

export const scheduler = nest({
  'tasks.notes.removed':
    '“Đã gỡ khỏi mã”: sau `scheduler sync --finalize`, các lịch không còn trong mã được đánh dấu như vậy; lịch sử của chúng được giữ và không chạy lại được.',
  'empty.description':
    'Lịch được khai báo trong mã bằng `defineSchedule` bởi plugin hoặc ứng dụng. Hãy cài một plugin có khai báo lịch, hoặc khai báo một lịch trong ứng dụng rồi khởi động lại, và chúng sẽ hiện ở đây.',
  'detail.key': 'Khoá',
  'detail.sourceCode':
    'Mã (`defineSchedule`). Muốn đổi quy tắc hoặc đích, hãy đổi mã và triển khai lại.',
  'run.title': '{{title}} · {{time}}',
  'config.rows.configuration': 'Cấu hình job',
  'config.rows.backend': 'Backend',
  'config.selectedByScheduler':
    'Được chọn bởi `scheduler.jobs` (`SCHEDULER_JOBS`) chỉ cho các lịch.',
  'config.selectedByDefault':
    'Chưa đặt `scheduler.jobs`, nên các lịch theo `jobs.default`.',
  'config.selectedByBuiltIn':
    'Chưa đặt `scheduler.jobs` lẫn `jobs.default`, nên dùng mặc định có sẵn.',
  'config.connectionValue': '{{connection}} · namespace {{namespace}}',
  'config.namespaceOnly': 'namespace {{namespace}}',
  'config.redis.step1':
    'Cài plugin thương mại `@nocobase/app-plugin-jobs-redis` và đăng ký nó trên mọi phiên bản chạy.',
  'config.removed.warningHint':
    'Chúng không chạy khi đến hạn (nhật ký ghi “A schedule fired that this instance has no definition for”), nhưng danh sách tác vụ vẫn hiện chúng như bình thường.',
});

export const file = {
  ...nest({
    'storage.drivers.oss': 'Alibaba Cloud OSS',
    'storage.drivers.custom': 'Driver tuỳ chỉnh',
    'storage.location.bucketMissing': 'chưa đặt bucket',
    'storage.visibility.unknown': 'Do driver quyết định',
    'storage.urls.application': 'Do ứng dụng phục vụ (stream)',
    'storage.problems.LOCATION_MISSING': 'location đang trống',
    'storage.problems.BUCKET_MISSING': 'bucket đang trống',
    'storage.problems.REGION_MISSING': 'region đang trống',
    'storage.problems.REGION_INVALID': 'region phải có dạng oss-<region>',
    'storage.problems.SETTINGS_INVALID': 'timeout hoặc domain không hợp lệ',
    'storage.howToChangeNote':
      'Cũng hỗ trợ Alibaba Cloud OSS (`oss`) và driver tuỳ chỉnh. Hãy triển khai lại sau khi đổi, và nâng giới hạn kích thước yêu cầu của máy chủ trung gian lên ít nhất bằng kích thước tệp tối đa.',
    'storage.check.scope':
      'Chỉ một tệp tạm trong thư mục `nocobase-check/` của đĩa được ghi, đọc và xoá; tệp nghiệp vụ không bị đụng tới. Khi có nhiều phiên bản chạy, chỉ phiên bản này được kiểm tra.',
    'storage.check.details.bytes': '{{bytes}} byte khớp',
  }),
  // A flat key of the plugin.
  'files.ooxmlLoadFailed': 'Không hiển thị được tệp Office Open XML này.',
};

export const foundation = nest({
  'columns.plugin': 'Plugin',
  'status.unknown': 'Chưa rõ · Cần build lại',
  'reasons.unknown':
    'Ứng dụng này được build trước khi bản build ghi lại những plugin dòng lệnh nào được đăng ký, nên không biết được plugin này đã bật chưa. Hãy chạy lại pnpm build và triển khai lại để xem.',
  'commands.description':
    'Chạy trong thư mục mã của ứng dụng rồi khởi động lại; với ứng dụng đang chạy thật, hãy build và triển khai lại.',
  'enable.live':
    'Ứng dụng đang chạy thật: commit thay đổi, chạy pnpm build --tar và nâng cấp bằng trình cài đặt.',
  'enable.data':
    'Lần khởi động đầu tiên tạo các bảng của nó. Tắt nó sau này bằng plugin unregister vẫn giữ dữ liệu.',
});

/** This plugin's own keys are flat (`'push.active'`), so the override is flat too. */
export const notificationWebPush = {
  'push.active': 'Đang bật',
  'push.paused': 'Tạm dừng',
  'push.pause': 'Tạm dừng',
  'push.resume': 'Tiếp tục',
  'push.ios':
    'Trên iOS hoặc iPadOS 16.4 trở lên, hãy mở trình đơn Chia sẻ của Safari, chọn Thêm vào màn hình chính, rồi mở ứng dụng từ biểu tượng đó để đăng ký nhận thông báo.',
  'push.testNetwork':
    'Máy chủ không kết nối được tới dịch vụ push. Hãy nhờ quản trị viên kiểm tra mạng và máy chủ trung gian Web Push.',
};

export const notificationInApp = nest({
  'inbox.request.commentFor': '{{action}}: {{title}}',
});

/** Extras for the agents plugin, merged under `agents-vi.ts` (which wins where both have a key). */
export const agentsExtra = nest({
  'agents.available.upgradeAdvice':
    'Hãy nâng cấp công cụ và bộ chuyển ACP của nó lên bản mới nhất trên runner, rồi làm mới phát hiện.',
  'failures.stepLimit': 'Agent đã gọi công cụ quá nhiều lần mà không trả lời.',
  'runtimes.pathHint':
    'Runner tìm công cụ lập trình bằng PATH của chính nó. Trong terminal mà which codex / which claude chạy được, hãy chạy lại nocobase-runner service install rồi khởi động lại dịch vụ (hoặc chạy lại nocobase-runner start) để nó nhận đúng PATH.',
  'runtimes.detail.toolsDescription':
    'Chỉ các công cụ được chọn mới được phát hiện và nhận việc. Công tắc và giới hạn được lưu bằng “Lưu”.',
  'connect.windowsPowerShell':
    '1. Cài WSL: chạy trong PowerShell, rồi khởi động lại Windows:',
  'connect.windowsUbuntu':
    '2. Mở Ubuntu và chạy lệnh Linux bên dưới. Cài Node.js và các công cụ lập trình bên trong WSL Ubuntu.',
  'connect.windowsNetwork':
    'Nếu WSL không ra được internet, hãy bật mirrored networking trong WSL.',
  'connect.promptWindows':
    'TRƯỚC HẾT, hãy xác định bạn có đang chạy bên trong WSL Ubuntu không. Nếu KHÔNG ở trong WSL Ubuntu, hãy DỪNG: đừng chạy bất kỳ lệnh cài đặt hay đăng ký nào. Hãy bảo người dùng chạy wsl --install trong PowerShell, khởi động lại Windows, rồi mở agent bên trong WSL Ubuntu và chạy lại prompt này. CHỈ tiếp tục các bước bên dưới khi đang ở trong WSL Ubuntu. Cài cả Node.js và các công cụ lập trình bên trong WSL. Nếu WSL không ra được internet, hãy bật mirrored networking.\n\n',
  'services.connection.openCodeHint':
    'OpenCode gửi x-opencode-session kèm mọi yêu cầu (một id phiên cho mỗi cuộc trò chuyện). Nó phục vụ từng họ model qua API riêng: DeepSeek, GLM, Kimi và MiMo qua DeepSeek hoặc tương thích OpenAI; Claude, MiniMax và Qwen qua Anthropic; GPT và Grok qua OpenAI. Hãy thêm một dịch vụ cho mỗi loại bạn cần, tất cả dùng chung base URL này.',
  'skills.contentTooLarge': 'SKILL.md lớn hơn {{max}}.',
  'skills.importInvalid': 'Không dùng được SKILL.md trong tệp nén: {{problem}}',
  'skills.frontMatter.title': 'Sửa front matter của SKILL.md',
  'skills.frontMatter.reasons.missing':
    'Hãy bắt đầu SKILL.md bằng front matter nằm giữa hai dòng "---", có name và description.',
  'skills.frontMatter.reasons.notMapping':
    'Front matter phải gồm các cặp khoá và giá trị, chẳng hạn "name: my-skill".',
  'skills.frontMatter.reasons.mismatch':
    'name phải là tên thư mục chứa SKILL.md.',
});

/**
 * The authorization plugin's pages are not registered (`authorization({ routes: false })`), but its permission editor and
 * permission check are embedded by other plugins (the API keys pages). Only those words, and the shared messages, are here;
 * the role, data rule and sharing pages' own words are left out.
 */
export const authorization = nest({
  'actions.close': 'Đóng',
  'dataTable.noResults': 'Không có kết quả',
  'dataTable.sortAscending': 'Tăng dần',
  'dataTable.sortDescending': 'Giảm dần',
  'dataTable.sort': 'Sắp xếp',
  'dataTable.sortBy': 'Sắp xếp theo',
  'dataTable.filters': 'Bộ lọc',
  'dataTable.filtersApplied': 'Bộ lọc · {{count}}',
  'dataTable.selectPage': 'Chọn tất cả trên trang này',
  'dataTable.hideColumn': 'Ẩn',
  'dataTable.view': 'Hiển thị',
  'dataTable.toggleColumns': 'Bật tắt cột',
  'dataTable.selectedCount': 'Đã chọn {{selected}} trên {{total}} dòng.',
  'dataTable.rowsPerPage': 'Số dòng mỗi trang',
  'dataTable.pageOf': 'Trang {{page}} trên {{pageCount}}',
  'dataTable.firstPage': 'Đến trang đầu',
  'dataTable.previousPage': 'Đến trang trước',
  'dataTable.nextPage': 'Đến trang sau',
  'dataTable.lastPage': 'Đến trang cuối',
  'formFeedback.field': 'Giá trị này bị từ chối. Hãy kiểm tra và thử lại.',
  'formFeedback.invalid': 'Hãy kiểm tra các ô được tô sáng rồi thử lại.',
  'formFeedback.failed':
    'Không lưu được. Dữ liệu bạn nhập vẫn được giữ. Hãy thử lại.',
  'formFeedback.network':
    'Không kết nối được. Hãy kiểm tra kết nối rồi thử lại. Dữ liệu bạn nhập vẫn được giữ.',
  'formFeedback.denied':
    'Với quyền hiện tại, bạn không gửi được biểu mẫu này. Dữ liệu bạn nhập vẫn được giữ.',
  'listFeedback.loading': 'Đang tải',
  'listFeedback.empty': 'Chưa có dữ liệu',
  'listFeedback.noResults': 'Không có kết quả',
  'listFeedback.forbidden': 'Không có quyền truy cập',
  'listFeedback.unauthenticated': 'Phiên đã hết hạn',
  'listFeedback.failed': 'Không tải được danh sách',
  'listFeedback.refreshFailed':
    'Làm mới không thành công; đang hiện dữ liệu trước đó',
  'listFeedback.retry': 'Thử lại',
  'listFeedback.retrying': 'Đang thử lại…',
  'listFeedback.clear': 'Xoá bộ lọc',
  'listFeedback.signIn': 'Đăng nhập',
  'status.loading': 'Đang tải',
  'status.refreshing': 'Đang làm mới',
  'pendingFeedback.working': 'Đang xử lý…',
  'pendingFeedback.longWait':
    'Việc này lâu hơn bình thường. Bạn có thể chờ tiếp.',
  'settings.permissionManagement': 'Vai trò và quyền',
  'settings.permissionManagementDescription':
    'Đặt những gì mỗi vai trò được mở, được làm và dữ liệu được xem.',
  'settings.rolesDescription':
    'Chọn trang và thao tác mà mỗi vai trò được dùng.',
  'settings.createRoleAction': 'Tạo',
  'settings.deleteRole': 'Xoá vai trò',
  'settings.deleteRoleHint':
    'Xoá “{{name}}”? Thành viên sẽ mất các quyền do vai trò này cấp.',
  'settings.roleKeyHint': 'Khoá vai trò không đổi được sau khi tạo.',
  'settings.editRole': 'Sửa vai trò',
  'settings.dataRules': 'Quy tắc dữ liệu',
  'settings.dataRulesDescription':
    'Đặt quyền truy cập bản ghi mặc định, quy tắc chia sẻ và hạn chế.',
  'settings.noDataRules': 'Ứng dụng này chưa cài quy tắc dữ liệu nào.',
  'settings.listChanged': 'Danh sách đã thay đổi. Hãy thử lại.',
  'settings.unnamedPage': 'Trang chưa đặt tên ({{path}})',
  'settings.keyConflict': 'Khoá vai trò này đã được dùng.',
  'settings.userPermissions': 'Người dùng và tài khoản',
  'settings.readUsers': 'Xem người dùng',
  'settings.createUsers': 'Tạo người dùng',
  'settings.updateUsers': 'Sửa người dùng',
  'settings.assignRole': 'Gán vai trò',
  'settings.identityConflict': 'Email hoặc tên đăng nhập này đã được dùng.',
  'settings.signInAgain': 'Đăng nhập lại',
  'settings.reload': 'Tải lại vai trò',
  'settings.roles': 'Vai trò',
  'settings.roleSearch': 'Tìm theo tên vai trò',
  'settings.newRole': 'Vai trò mới',
  'settings.roleName': 'Tên vai trò',
  'settings.key': 'Khoá',
  'settings.actions': 'Thao tác',
  'settings.actionsFor': 'Thao tác cho {{name}}',
  'settings.clear': 'Xoá bộ lọc',
  'settings.save': 'Lưu',
  'settings.cancel': 'Huỷ',
  'settings.saving': 'Đang lưu…',
  'settings.confirm': 'Xác nhận',
  'settings.enable': 'Bật',
  'settings.disable': 'Tắt',
  'settings.revokeSessions': 'Thu hồi phiên đăng nhập',
  'settings.saved': 'Đã lưu "{{name}}"',
  'settings.required': 'Hãy nhập giá trị cho ô này',
  'settings.protected': 'Được bảo vệ',
  'settings.protectedHint':
    'Vai trò này được bảo vệ. Chỉ các thay đổi được cho phép rõ ràng mới làm được.',
  'settings.unsaved': 'Có thay đổi chưa lưu',
  'settings.discardTitle': 'Bỏ thay đổi?',
  'settings.discardHint': 'Các thay đổi chưa lưu của bạn sẽ mất.',
  'settings.failed': 'Không hoàn tất được yêu cầu. Hãy thử lại.',
  'settings.invalidRequest':
    'Có giá trị không hợp lệ. Hãy kiểm tra dữ liệu nhập hoặc bộ lọc rồi thử lại.',
  'settings.retry': 'Thử lại',
  'settings.loading': 'Đang tải',
  'settings.denied': 'Bạn không có quyền truy cập. Hãy liên hệ quản trị viên.',
  'settings.missing': 'Bản ghi này không tồn tại hoặc đã bị xoá.',
  'settings.conflict':
    'Yêu cầu xung đột với dữ liệu hiện tại. Hãy xem bản ghi mới nhất rồi thử lại.',
  'settings.sessionEnded': 'Phiên của bạn đã kết thúc. Hãy đăng nhập lại.',
  'settings.access': 'Quyền truy cập',
  'settings.pagesOutsideNavigation': 'Trang ngoài trình đơn',
  'settings.permissionReadOnlyHint': 'Các quyền này chỉ để xem.',
  'settings.noRecordScope': 'Dùng quy tắc mặc định',
  'settings.copyOfRole': '{{name}} (bản sao)',
  'settings.selectRole': 'Chọn một vai trò',
  'settings.duplicateRole': 'Nhân bản thành vai trò mới',
  'settings.rename': 'Đổi tên',
  'settings.renameTitle': 'Đổi tên vai trò',
  'settings.discardChanges': 'Bỏ thay đổi',
  'settings.unrestrictedRole': 'Mọi quyền',
  'settings.openPage': 'Mở trang',
  'settings.escalation.roles':
    'Ai tạo hoặc đổi được vai trò thì cấp được mọi quyền cho bất kỳ vai trò nào, kể cả vai trò của chính mình. Máy chủ không giới hạn họ trong những quyền họ đang có, nên chỉ cấp cho quản trị viên đáng tin cậy.',
  'settings.escalation.users':
    'Gán vai trò cho người dùng là cho họ mọi thứ vai trò đó cho phép, kể cả vai trò quản trị. Chỉ cấp cho quản trị viên đáng tin cậy.',
  'settings.reviewAndSave': 'Xem lại và lưu',
  'settings.unsavedCount_one': '{{count}} thay đổi chưa lưu',
  'settings.unsavedCount_other': '{{count}} thay đổi chưa lưu',
  'settings.unsavedCountRisky_one':
    '{{count}} thay đổi chưa lưu · có quyền rủi ro cao',
  'settings.unsavedCountRisky_other':
    '{{count}} thay đổi chưa lưu · có quyền rủi ro cao',
  'settings.review.title': 'Xem lại thay đổi',
  'settings.review.description_one':
    'Hãy kiểm tra thay đổi này trước khi lưu. Thành viên không được liệt kê: thêm hay bớt một người có hiệu lực ngay.',
  'settings.review.description_other':
    'Hãy kiểm tra {{count}} thay đổi này trước khi lưu. Thành viên không được liệt kê: thêm hay bớt một người có hiệu lực ngay.',
  'settings.review.highRisk_one':
    '{{count}} thay đổi cấp quyền rủi ro cao. Hãy chắc chắn mọi người trong vai trò này nên có quyền đó.',
  'settings.review.highRisk_other':
    '{{count}} thay đổi cấp quyền rủi ro cao. Hãy chắc chắn mọi người trong vai trò này nên có các quyền đó.',
  'settings.review.role': 'Vai trò',
  'settings.review.renamed': 'Đổi tên thành “{{name}}”',
  'settings.review.other': 'Bộ lọc bản ghi đã đổi',
  'settings.review.tabs.menus': 'Quyền mở trang',
  'settings.review.tabs.objects': 'Thao tác',
  'settings.review.tabs.settings': 'Cài đặt hệ thống',
  'settings.review.added': 'Được phép',
  'settings.review.removed': 'Đã gỡ',
  'settings.review.scope': 'Phạm vi đã đổi',
  'settings.review.ownerAction': '{{owner}} · {{action}}',
  'settings.review.back': 'Quay lại sửa',
  'settings.review.confirm': 'Xác nhận và lưu',
  'settings.members.otherRoles': 'Vai trò khác',
  'settings.members.checkPermissions': 'Kiểm tra quyền',
  'settings.members.tab': 'Thành viên',
  'settings.members.tabCount': 'Thành viên {{count}}',
  'settings.members.description_one': '{{count}} thành viên giữ vai trò này.',
  'settings.members.description_other': '{{count}} thành viên giữ vai trò này.',
  'settings.members.empty': 'Chưa ai giữ vai trò này.',
  'settings.members.member': 'Thành viên',
  'settings.members.type': 'Loại',
  'settings.members.add': 'Thêm thành viên',
  'settings.members.addTitle': 'Thêm thành viên',
  'settings.members.addDescription': 'Mỗi người bạn thêm giữ vai trò này ngay.',
  'settings.members.search': 'Tìm theo tên',
  'settings.members.noMatches': 'Không có kết quả khớp',
  'settings.members.alreadyMember': 'Đã là thành viên',
  'settings.members.addOne': 'Thêm',
  'settings.members.addMember': 'Thêm {{name}}',
  'settings.members.added': 'Đã thêm {{name}}',
  'settings.members.remove': 'Gỡ',
  'settings.members.removeMember': 'Gỡ {{name}}',
  'settings.members.removed': 'Đã gỡ {{name}}',
  'settings.members.keepOne': 'Vai trò này phải còn ít nhất một thành viên.',
  'settings.members.immediate':
    'Thêm và gỡ thành viên có hiệu lực ngay, không cần lưu.',
  'settings.members.more':
    'Đang hiện {{shown}} trên {{total}}. Hãy tìm kiếm để thu hẹp danh sách.',
  'settings.keyPermissions.missing': 'Bạn không có: {{actions}}',
  // The plugin lists every settings page by name; a person making a key does not need the list.
  'settings.keyPermissions.settingsVisible':
    'Khoá còn mở được một số trang trong Cài đặt hệ thống.',
  'settings.keyPermissions.settingsNoneVisible':
    'Khoá không mở trang nào trong Cài đặt hệ thống.',
  'settings.keyPermissions.selectedRecords': 'Bản ghi được chọn',
  'settings.keyPermissions.recordsChosen': 'Bản ghi đã chọn: {{count}}',
  'settings.permissionEditor.menusTab': 'Quyền mở trang',
  'settings.permissionEditor.objectsTab': 'Thao tác',
  'settings.permissionEditor.settingsTab': 'Cài đặt hệ thống',
  'settings.permissionEditor.noMenus': 'Không có trang',
  'settings.permissionEditor.emptyPage':
    '“{{menu}}” được mở cho vai trò này, nhưng vai trò chưa xem được {{object}}, nên trang mở ra trống.',
  'settings.permissionEditor.openView': 'Bật “{{action}}”',
  'settings.permissionEditor.opensWith': 'Hiện cùng “{{action}}”',
  'settings.permissionEditor.attention_one': '{{count}} trang cần chú ý',
  'settings.permissionEditor.attention_other': '{{count}} trang cần chú ý',
  'settings.permissionEditor.objects': 'Thao tác',
  'settings.permissionEditor.search': 'Tìm đối tượng hoặc thao tác',
  'settings.permissionEditor.clearSearch': 'Xoá tìm kiếm',
  'settings.permissionEditor.noResults': 'Không có đối tượng hay thao tác khớp',
  'settings.permissionEditor.empty':
    'Ứng dụng này chưa khai báo thao tác nào. Các thao tác như “Xem khách hàng” được khai báo khi dựng một tính năng nghiệp vụ, rồi hiện ở đây để bật cùng một phạm vi dữ liệu.',
  'settings.permissionEditor.objectEnabled': 'Bật {{enabled}} trên {{total}}',
  'settings.permissionEditor.objectOff': 'Tắt',
  'settings.permissionEditor.objectColumn': 'Đối tượng',
  'settings.permissionEditor.viewColumn': 'Xem · phạm vi dữ liệu',
  'settings.permissionEditor.operationsColumn': 'Thao tác',
  'settings.permissionEditor.selectObject': 'Mọi thao tác trên {{object}}',
  'settings.permissionEditor.selectGroup': 'Mọi thao tác trong {{group}}',
  'settings.permissionEditor.selectAll': 'Mọi thao tác',
  'settings.permissionEditor.quickAllHint':
    'Bật mọi thao tác trừ các thao tác rủi ro cao',
  'settings.permissionEditor.sameAsViewShort': 'Như quyền xem',
  'settings.permissionEditor.groupEnabled':
    'Bật {{enabled}} trên {{total}} đối tượng',
  'settings.permissionEditor.objectsHint':
    'Chọn một trang là bật các thao tác trang đó dùng; hãy chỉnh chúng ở đây. Chọn có hiệu lực ngay; bấm nhãn phạm vi để đổi phạm vi dữ liệu, và nhãn nét đứt nghĩa là giống quyền xem.',
  'settings.permissionEditor.onlyEnabled': 'Chỉ hiện mục đang bật',
  'settings.permissionEditor.sameAsView': 'Như quyền xem ({{scope}})',
  'settings.permissionEditor.sameAsObjectView':
    'Như quyền xem {{object}} ({{scope}})',
  'settings.permissionEditor.needsView': 'Cần quyền xem {{object}}',
  'settings.permissionEditor.scopeFor': 'Phạm vi dữ liệu của {{action}}',
  'settings.permissionEditor.scopeForSlot': '{{action}}: {{scope}}',
  'settings.permissionEditor.managed': 'Do ứng dụng quản lý',
  'settings.permissionEditor.unrestrictedTitle': 'Mọi quyền (không hạn chế)',
  'settings.permissionEditor.unrestrictedDescription':
    'Vai trò này mở mọi trang và làm mọi thao tác trên mọi dữ liệu, kể cả các trang và thao tác thêm sau này. Không có gì để đặt.',
  'settings.permissionEditor.confirmDisable_one':
    'Tắt {{actions}} cũng tắt {{dependents}}, vì thao tác đó cần nó.',
  'settings.permissionEditor.confirmDisable_other':
    'Tắt {{actions}} cũng tắt {{dependents}}, vì các thao tác đó cần nó.',
  'settings.permissionEditor.confirm': 'Tắt',
  'settings.permissionEditor.confirmDisableTitle': 'Tắt luôn các mục này?',
  'settings.permissionEditor.confirmRisky':
    '“{{action}}” là thao tác rủi ro cao.',
  'settings.permissionEditor.confirmRiskyTitle': 'Bật thao tác rủi ro cao?',
  'settings.permissionEditor.confirmRiskyAction': 'Bật',
  'settings.permissionEditor.dismiss': 'Bỏ qua',
  'settings.permissionEditor.noticeScopeReset_one':
    '{{actions}} lại theo phạm vi của quyền xem ({{view}}).',
  'settings.permissionEditor.noticeScopeReset_other':
    '{{actions}} lại theo phạm vi của quyền xem ({{view}}).',
  'settings.permissionEditor.noticeAutoEnabled':
    'Cũng đã bật {{actions}}, vì thao tác này cần chúng.',
  'settings.permissionEditor.noticeStaysOff': '{{action}} vẫn tắt.',
  'settings.permissionEditor.noticeTurnOnFirst_one':
    'Nó cần {{actions}}, mà thao tác này không bao giờ tự bật. Hãy bật nó trước.',
  'settings.permissionEditor.noticeTurnOnFirst_other':
    'Nó cần {{actions}}, mà các thao tác này không bao giờ tự bật. Hãy bật chúng trước.',
  'settings.permissionEditor.noticeManagedRequirement_one':
    'Nó cần {{actions}}, do ứng dụng quản lý và không bật được ở đây.',
  'settings.permissionEditor.noticeManagedRequirement_other':
    'Nó cần {{actions}}, do ứng dụng quản lý và không bật được ở đây.',
  'settings.permissionEditor.noticeManagedDependent_one':
    'Không tắt gì cả: {{actions}} do ứng dụng quản lý và cần nó.',
  'settings.permissionEditor.noticeManagedDependent_other':
    'Không tắt gì cả: {{actions}} do ứng dụng quản lý và cần nó.',
  'settings.permissionEditor.operationCount': '{{enabled}}/{{total}} thao tác',
  'settings.permissionEditor.opensEmpty': 'Mở ra trống',
  'settings.permissionEditor.defaultsAdded':
    'Cũng cho phép {{actions}} với phạm vi mặc định.',
  'settings.permissionEditor.adjustOperations': 'Chỉnh ở mục Thao tác',
  'settings.permissionEditor.usedOn': 'Dùng ở: {{pages}}',
  'settings.permissionEditor.notOnPage': 'Không dùng ở trang nào',
  'settings.permissionEditor.missingPage':
    'Vai trò này không mở được {{pages}}: các thao tác này chỉ chạy qua trang khác hoặc API.',
  'settings.permissionEditor.sensitive': 'Nhạy cảm',
  'settings.permissionEditor.highRisk': 'Rủi ro cao',
  'settings.permissionEditor.settingsPageColumn': 'Trang cài đặt',
  'settings.permissionEditor.settingsEntryColumn': 'Mở trang',
  'settings.permissionEditor.settingsActionsColumn': 'Quản lý',
  'settings.permissionEditor.searchSettings': 'Tìm trang cài đặt hoặc thao tác',
  'settings.permissionEditor.settingsGroupEnabled':
    'Mở {{enabled}} trên {{total}} trang',
  'settings.permissionEditor.settingsVisible':
    'Vai trò này thấy trong Cài đặt hệ thống: {{pages}}.',
  'settings.permissionEditor.settingsNoneVisible':
    'Vai trò này không thấy trang nào trong Cài đặt hệ thống. Chọn Mở trang để hiện một trang.',
  'settings.permissionEditor.publicPage': 'Mọi người',
  'settings.permissionEditor.searchPages': 'Tìm trang',
  'settings.permissionEditor.onlyChecked': 'Chỉ hiện mục đã chọn',
  'settings.permissionEditor.noMatchingPages': 'Không có trang khớp',
  'settings.permissionEditor.groupChecked': 'Đã chọn {{checked}}/{{total}}',
  'settings.permissionEditor.toggleGroup': 'Hiện hoặc ẩn {{group}}',
  'settings.permissionEditor.usedOnLabel': 'Dùng ở',
  'settings.permissionEditor.pageOpens': 'Vai trò này mở được trang này',
  'settings.permissionEditor.pageClosed': 'Vai trò này không mở được trang này',
  'settings.permissionEditor.tabChanges_one': '{{count}} thay đổi chưa lưu',
  'settings.permissionEditor.tabChanges_other': '{{count}} thay đổi chưa lưu',
  'settings.permissionEditor.humanOnly': 'Chỉ dành cho người',
  'settings.permissionEditor.lapsed': 'Đã mất hiệu lực',
  'settings.permissionEditor.otherOperations': 'Thao tác khác',
  'settings.permissionCheck.key.title': 'API key',
  'settings.permissionCheck.key.step': 'Khoá',
  'settings.permissionCheck.key.disabled':
    'Khoá này đã tắt: mọi yêu cầu gửi bằng nó đều bị từ chối.',
  'settings.permissionCheck.key.expired':
    'Khoá này đã hết hạn: mọi yêu cầu gửi bằng nó đều bị từ chối.',
  'settings.permissionCheck.key.unbounded':
    'Khoá làm được mọi việc mà các vai trò của người giữ nó cho phép.',
  'settings.permissionCheck.key.bounded':
    'Số thao tác khoá cho phép: {{count}}. Nó chỉ chạm tới những gì vai trò của người giữ và quy tắc dữ liệu cũng cho phép.',
  'settings.permissionCheck.key.personless':
    'Nó không hành động như một người: quyền mặc định và quy tắc chia sẻ thêm bản ghi tính theo “tôi” không thêm gì cho nó. Quy tắc hạn chế vẫn áp dụng.',
  'settings.permissionCheck.key.objects':
    '{{business}}: giới hạn ở các bản ghi được chọn ({{count}}).',
  'settings.permissionCheck.key.stepUnbounded':
    'Khoá không thu hẹp gì: các vai trò của người giữ quyết định.',
  'settings.permissionCheck.key.stepMissing':
    'Khoá không có thao tác này nên bị từ chối.',
  'settings.permissionCheck.key.stepCovers': 'Khoá có thao tác này.',
  'settings.permissionCheck.key.configured':
    'Đã cấu hình cho {{scope}}: {{records}}.',
  'settings.permissionCheck.key.reached': 'Hiện chạm tới: {{records}}.',
  'settings.permissionCheck.key.recordsFailed':
    'Không đọc được khoá hiện chạm tới những bản ghi nào trong số này. Hãy thử lại.',
  'settings.permissionCheck.key.leftOut':
    'Bị loại bởi vai trò và quy tắc dữ liệu bên dưới: {{records}}.',
  'settings.permissionCheck.key.intersection':
    'Các bản ghi nó chạm tới là những bản ghi khoá giữ lại mà vai trò và quy tắc dữ liệu bên dưới cũng chạm tới.',
  'settings.permissionCheck.key.allRecords': 'mọi bản ghi',
  'settings.permissionCheck.key.noRecords': 'không có bản ghi nào',
  'settings.permissionCheck.key.chosen':
    'bản ghi được chọn ({{count}}): {{ids}}',
  'settings.permissionCheck.subjectKind': 'Ai',
  'settings.permissionCheck.member': 'Một thành viên',
  'settings.permissionCheck.title': 'Kiểm tra quyền',
  'settings.permissionCheck.description':
    'Kiểm tra quyền của một thành viên hoặc API key.',
  'settings.permissionCheck.user': 'Người dùng',
  'settings.permissionCheck.searchUser': 'Tìm người dùng theo tên hoặc email',
  'settings.permissionCheck.noUsers': 'Không có người dùng khớp.',
  'settings.permissionCheck.changeUser': 'Chọn người dùng khác',
  'settings.permissionCheck.pickUser':
    'Hãy chọn một người dùng để xem quyền của họ.',
  'settings.permissionCheck.mode': 'Kiểm tra gì',
  'settings.permissionCheck.all': 'Mọi quyền',
  'settings.permissionCheck.one': 'Kiểm tra một thao tác',
  'settings.permissionCheck.roles': 'Vai trò',
  'settings.permissionCheck.noRoles': 'Người dùng này không giữ vai trò nào.',
  'settings.permissionCheck.unrestricted':
    'Người dùng này giữ một vai trò không hạn chế: mọi kiểm tra đều đạt.',
  'settings.permissionCheck.allowed': 'Người dùng này được làm gì',
  'settings.permissionCheck.nothing':
    'Người dùng này không được làm gì có thể cấu hình.',
  'settings.permissionCheck.withinScope': 'Trong một phạm vi dữ liệu',
  'settings.permissionCheck.scopeTitle': 'Bản ghi người dùng này chạm tới',
  'settings.permissionCheck.scopeConditions': 'Điều kiện:',
  'settings.permissionCheck.fromRoles': 'từ {{roles}}',
  'settings.permissionCheck.fromRules': 'từ quy tắc {{rules}}',
  'settings.permissionCheck.tables': 'Bảng dữ liệu',
  'settings.permissionCheck.object': 'Đối tượng',
  'settings.permissionCheck.chooseObject': 'Chọn một đối tượng',
  'settings.permissionCheck.action': 'Thao tác',
  'settings.permissionCheck.chooseAction': 'Chọn một thao tác',
  'settings.permissionCheck.can': 'Được “{{action}}” trên {{object}}',
  'settings.permissionCheck.canWithin':
    'Được “{{action}}” trên {{object}}, trong một phạm vi dữ liệu',
  'settings.permissionCheck.cannot': 'Không được “{{action}}” trên {{object}}',
  'settings.permissionCheck.stepRole': 'Vai trò',
  'settings.permissionCheck.stepRoleBy': 'Được cho phép bởi',
  'settings.permissionCheck.openRole': 'Mở vai trò này',
  'settings.permissionCheck.stepRoleNone':
    'Không vai trò nào của người dùng này cho phép.',
  'settings.permissionCheck.step.defaultAccess': 'Quyền mặc định thêm',
  'settings.permissionCheck.step.sharingRules': 'Quy tắc chia sẻ thêm',
  'settings.permissionCheck.step.restrictionRules': 'Quy tắc hạn chế giới hạn',
  'settings.permissionCheck.noRules': 'Không có quy tắc nào áp dụng.',
  'settings.permissionCheck.notInstalled': 'Chưa cài trong ứng dụng này.',
  'settings.permissionCheck.reasons': 'Chi tiết kỹ thuật',
});
