# Kế hoạch build Kế toán giai đoạn 1

Trạng thái: **đang làm** (chủ dự án nói "lên kế hoạch kĩ rồi làm đi", 2026-11-27). Thiết kế ở
[accounting.md](accounting.md). Phiên điều phối chỉ giao việc và rà kết quả. Mọi việc code do phiên con làm.

## Luật giao việc

- **Đúng và đủ trường nhập liệu của ERPNext** (chủ dự án, 2026-11-27). Mỗi việc build nhận một bảng trường lấy từ tệp
  JSON của doctype ERPNext ([accounting-fields/](accounting-fields/)). Bảng ghi từng trường: tên, kiểu, bắt buộc, mặc định,
  điều kiện hiện, giai đoạn. Phiên con làm đủ mọi trường mang nhãn giai đoạn 1, không tự bớt, không tự thêm.
- Một việc một phiên con, ngữ cảnh mới, lời giao bằng tiếng Việt, tự đủ. Phiên con không tự sinh phiên con khác.
- Code theo bản đặc tả: Sonnet medium. Kiểm trên trình duyệt, chụp ảnh, chạy lại test: Haiku. Thiết kế giao diện còn mở:
  Opus high.
- Tối đa 3 phiên con cùng lúc. Các việc build chạy lần lượt trên cùng thư mục, vì cùng sửa `client/locales`, migration,
  provider. Phiên con chạy `tsc`, eslint, Playwright qua `flock /tmp/erp2-heavy.lock`.
- Mỗi việc build xong: test của nó xanh, commit, dừng. Phiên điều phối đọc diff, đối chiếu bảng trường rồi mới giao việc
  sau.

## Các bước

| #   | Việc                                                                                                                                                                                                                                                | Ai            | Phụ thuộc                   |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- | --------------------------- |
| S1  | Bảng trường: khai báo (tài khoản, công ty, cài đặt kế toán, năm tài chính, bộ phận, khách hàng, nhà cung cấp, mặt hàng, điều khoản thanh toán, ngân hàng, hình thức thanh toán, thuế)                                                               | Sonnet medium |                             |
| S2  | Bảng trường: hoá đơn bán, hoá đơn mua và các bảng con, thứ tự bút toán, luật kiểm                                                                                                                                                                   | Sonnet medium |                             |
| S3  | Bảng trường: sổ cái, sổ công nợ, chứng từ thanh toán, phiếu kế toán, đối trừ, gỡ đối trừ, công cụ hoá đơn đầu kỳ, kỳ kế toán, phiếu kết chuyển                                                                                                      | Sonnet medium |                             |
| B1  | Khung danh mục dạng cây                                                                                                                                                                                                                             | Sonnet medium | S1                          |
| B2  | Tài khoản (kèm hệ thống tài khoản Thông tư 99/2025 và công cụ nạp), bộ phận, năm tài chính, cài đặt kế toán và tài khoản mặc định                                                                                                                   | Sonnet medium | B1                          |
| B3  | Nhà cung cấp, nhóm nhà cung cấp, điều khoản thanh toán, ngân hàng, tài khoản ngân hàng, hình thức thanh toán, mẫu thuế bán và mua, thuế theo mặt hàng; ô kế toán trên khách hàng, nhóm khách hàng, mặt hàng, nhóm hàng; phân hệ Kế toán và Mua hàng | Sonnet medium | B2                          |
| B4  | Sổ cái, sổ công nợ, đường ghi sổ, cổng ghi sổ trong bộ máy quy trình, huỷ                                                                                                                                                                           | Sonnet medium | B2, S3                      |
| B5  | Phiếu kế toán                                                                                                                                                                                                                                       | Sonnet medium | B4                          |
| B6  | Hàm tính tiền và thuế; hoá đơn bán, hoá đơn mua (cả trả hàng), lịch thanh toán, trạng thái, lịch quá hạn                                                                                                                                            | Sonnet medium | B3, B5, S2                  |
| B7  | Chứng từ thanh toán, tiền trả trước, công cụ đối trừ, gỡ đối trừ, tự gỡ khi huỷ hoá đơn                                                                                                                                                             | Sonnet medium | B6                          |
| B8  | Công cụ hoá đơn đầu kỳ, hạn mức công nợ, ngày khoá sổ                                                                                                                                                                                               | Sonnet medium | B7                          |
| B9  | Báo cáo: sổ cái chi tiết, bảng cân đối số phát sinh, tuổi nợ, sổ chi tiết công nợ, bảng kê theo thuế suất                                                                                                                                           | Sonnet medium | B8                          |
| U0  | Thiết kế giao diện các màn hình kế toán (cây tài khoản, chứng từ có dòng, phân bổ, đối trừ, báo cáo), xem mẫu tham khảo trước                                                                                                                       | Opus high     | B3                          |
| U1… | Build giao diện theo U0, mỗi nhóm trang một việc                                                                                                                                                                                                    | Sonnet medium | U0 và việc server tương ứng |
| H…  | Kiểm trên trình duyệt 1440, 1024, 768, 390 sau mỗi U                                                                                                                                                                                                | Haiku         | U tương ứng                 |

## Nhật ký

- 2026-11-27: viết kế hoạch; giao S1, S2, S3.
- 2026-11-27: S1 xong ([khai-bao.md](accounting-fields/khai-bao.md)). Đối chiếu bằng máy với tệp JSON của ERPNext: 36
  doctype đủ 100% trường; Company và Item chỉ lấy phần kế toán. Chốt các chỗ S1 ghi "chưa chắc": địa chỉ, liên hệ và
  điều kiện địa chỉ của Tax Rule để giai đoạn 2; `so_required`, `dn_required`, `over_billing_allowance` áp khi có đơn bán,
  phiếu giao; `company` là giá trị cố định ẩn (một công ty); các cột `base_*` của dòng thuế lưu từ giai đoạn 1, hiện ở
  giai đoạn 3; `delete_linked_ledger_entries`, `make_payment_via_journal_entry` không làm; hành vi phía trình duyệt (lọc
  ô chọn, tự điền) ghi vào U0 và lời giao từng việc. Giao B1 (gồm cây cho nhóm hàng, nhóm khách hàng, khu vực, như
  ERPNext).
- 2026-11-27: S2 xong ([hoa-don.md](accounting-fields/hoa-don.md)), đối chiếu bằng máy: 10 doctype đủ 100% trường. Chốt
  theo ERPNext: hoá đơn bán không có xoá nợ (ERPNext chỉ cho POS), bốn trường chuyển Không làm, thiết kế mục 4.1 sửa theo;
  xoá nợ phải thu làm bằng phiếu kế toán. Giữ giai đoạn 1 cho hoá đơn điều chỉnh tăng (`is_debit_note`), mức cộng thêm
  (`margin_*`), khoá dòng gốc khi trả hàng, hệ số quy đổi mặc định 1. Số còn nợ là cột lưu trên hoá đơn, tính lại từ sổ
  công nợ (`accounts/utils.py:2210`). Bảng giá theo ERPNext có cờ mua và bán (`price_list.json`): B3 thêm vào danh mục
  bảng giá. Dự án để giai đoạn 2 cùng chiều kế toán; địa chỉ, liên hệ chụp chuỗi như S1.
- 2026-11-27: S3 xong ([so-va-thanh-toan.md](accounting-fields/so-va-thanh-toan.md)), đối chiếu bằng máy: 21 doctype đủ
  100% trường. Chốt theo ERPNext, thiết kế sửa theo: gộp dòng sổ cái chỉ ở chứng từ thanh toán và phiếu kế toán khi bật
  cài đặt (mặc định tắt); đối trừ, gỡ đối trừ sửa liên kết tại chỗ như ERPNext, không sửa số tiền; chênh lệch tỷ giá có
  hai cơ chế; phiếu kế toán hơn 100 dòng, hoá đơn đầu kỳ từ 50 hoá đơn, phiếu kết chuyển lớn chạy qua việc nền. Kiểm cân
  và khoá sổ đặt trước khi ghi dòng nào (cùng giao dịch, kết quả như ERPNext). Nhánh ghi trả trước vào tài khoản riêng
  làm ở giai đoạn 1 (B7) vì cờ đã ở giai đoạn 1 trong S1, mặc định tắt. Giữ các giai đoạn S3 tự gán (mục 7-16). Tên năm
  cột chiều kế toán chốt ở B4.
- 2026-11-27: B1 xong. Khung danh mục có kiểu cây (`tree` trong khai báo, `server/documents/tree.ts`, port từ nestedset.py của
  ERPNext); nhóm hàng, nhóm khách hàng, khu vực là cây với gốc "Tất cả …" do migration `202611270900_catalog_trees` tạo; luật
  1 đến 8 có test; ô chọn lọc theo nhóm/lá, bộ lọc "thuộc nhánh" (`descendants`), API con và tổ tiên của một nút. Màn xem
  dạng cây chưa làm (bước giao diện U). Quy ước ở `.agents/rules/documents.md`, mục "Tree catalogs".
- 2026-11-27: B2 xong. Phân hệ Kế toán có ba danh mục (Tài khoản, Trung tâm chi phí, Năm tài chính; hai cây nhiều gốc nhờ
  `multiRoot` thêm vào khung cây), công ty và Cài đặt kế toán một hàng mỗi bảng, trang System settings › Kế toán (Công ty,
  Thiết lập, Sơ đồ tài khoản), bộ nạp sơ đồ từ mẫu và từ CSV/Excel (xoá sơ đồ cũ chỉ khi chưa có bút toán, tạo trung tâm chi phí
  gốc và "Chính", điền tài khoản mặc định theo loại và theo tệp `.defaults.json`), gộp tài khoản, lịch tự tạo năm tài chính
  mỗi ngày. Khung danh mục có thêm luật riêng từng loại (`DocumentService.useRules`). Chỗ chờ B4: câu hỏi "đã có bút toán"
  qua `LedgerProbe` (trả "chưa có"), chuyển bút toán khi gộp. Giai đoạn 1 chỉ một tiền tệ. `tsconfig.server.json` mang tệp mẫu
  sơ đồ sang `dist`. Quy ước ở `.agents/rules/accounting.md`.
- 2026-11-27: rà B2. Hệ thống tài khoản Thông tư 99/2025 (`server/accounting/charts/vn_tt99_2025.json`, 188 tài khoản, ce60573)
  dựng từ bản PDF chính thức; điều phối thêm 6321/6322 dưới 632 và 33881/33882 dưới 3388 như demo ERPNext, để giá vốn,
  chênh lệch kho và tài khoản tạm đầu kỳ mỗi thứ một tài khoản. B2 code (6b18a44) đủ 13/6/6/24/18 trường giai đoạn 1; test
  nạp tệp mẫu thật chạy lại xanh. Chốt thêm: `default_expense_account` của công ty lên giai đoạn 1 (hoá đơn mua lấy làm tài
  khoản chi phí khi mặt hàng không khai, như ERPNext), làm ở B3a. B3 tách hai: B3a đối tượng và điều khoản thanh toán, B3b
  ngân hàng, hình thức thanh toán, thuế, ô kế toán của mặt hàng.
- 2026-11-27: B3a xong. Nhà cung cấp, nhóm nhà cung cấp (phân hệ Mua hàng), điều khoản và mẫu điều khoản thanh toán; ô, dòng tài
  khoản và hạn mức thêm vào khách hàng và nhóm khách; bảng giá có cờ mua/bán; công ty có tài khoản chi phí mặc định và mẫu
  điều khoản mặc định (bộ nạp điền 6321). `creditLimit` và `creditDays` cũ của khách chuyển bằng migration. Khung thêm móc
  `lines` và `pickWhere`. Chưa làm: màn hình (bước U), kiểm hạn mức theo công nợ (B8), Hình thức thanh toán thật (B3b).
- 2026-11-27: B3b xong. Ngân hàng, tài khoản ngân hàng, hình thức thanh toán, mẫu thuế bán, mua và mẫu thuế mặt hàng (kèm ô
  "Loại thuế GTGT"); ô kế toán và dòng mặc định, thuế của mặt hàng và nhóm hàng; `modeOfPayment` của điều khoản thành liên
  kết. Bộ nạp sơ đồ tạo mẫu thuế GTGT từ `vn_tt99_2025.taxes.json`. Khung thêm ô `late`, `pickWhere` dạng danh sách và
  `pickWhereAny`. Mọi danh mục B3a, B3b có cấu hình màn hình và chỗ trong menu, form chỉ có ô đầu. Chưa làm: trình sửa
  dòng (bước U), tuyến mở `resolveItemDefaults`, tính ô của dòng thuế (B6).
- 2026-11-27: rà B3a (7c995fd), B3b (024be29). Đối chiếu bằng máy trường giai đoạn 1 của khai-bao.md với server: đủ;
  các tên còn lệch đều đã có sẵn dưới tên erp2 (`*_name` là `name`, `parent_*` là `parent` của khung cây, `stock_uom` là
  `uom`, `standard_rate` là `standardPrice`). Bảy ô `vf_*` của Item Default là ô ảo chỉ đọc hiện giá trị thừa hưởng: làm ở
  U3 bằng một route đọc `resolveItemDefaults` (B3b chưa có route). U0 xong (76aca4b, docs/design/accounting-ui.md); điều
  phối chốt bốn chỗ để chọn theo ERPNext. Chủ dự án bác giao diện phân hệ Kế toán (menu gập mở khác Kho, thiếu Tài khoản,
  Trung tâm chi phí, Năm tài chính, trang mẫu thuế không nhập được dòng, tiêu đề cột bị cắt) và đồng ý đổi thứ tự: F1 sửa
  các lỗi đó và ẩn danh mục chưa nhập được dòng, rồi U2 (trình sửa dòng) trước B4; U1, U3, U4 song song với B4; mọi bước
  có giao diện kiểm trên trình duyệt ở 1440, 1024, 768, 390 trước khi báo xong.
- 2026-11-27: F1 xong (sửa giao diện phân hệ Kế toán, Mua hàng). `BUSINESS_MODULES` đọc từ `CATALOG_MODULES` nên menu Kế toán và
  Mua hàng vẽ nhóm thành tiêu đề như Kho; Tài khoản, Trung tâm chi phí, Năm tài chính có mục khai ở `CATALOG_CONFIGS`
  (danh sách, cây làm ở U1) và ô chọn hiện số hiệu ở cột riêng bên trái tên (`number` tách khỏi `name` ở hai API options);
  năm danh mục có dòng con chưa nhập được (mẫu thuế bán, mua, theo mặt hàng, mẫu điều khoản, hình thức thanh toán) mang cờ
  `pending: 'U2'`, không có route, menu, thẻ ở trang chủ; U2 gỡ cờ khi có trình sửa dòng. Bảng bị cắt chữ tiêu đề vì đo cột
  lúc trình duyệt còn vẽ bằng font dự phòng (Trạng thái đo 98 px, cần 101 px) rồi giữ nguyên khi font Inter về: bảng nay đo lại
  khi font tải xong (`useFontEpoch`). Luật mới ở `.agents/rules/components.md` mục "Owner's review of 2026-11-27".
- 2026-11-27 U1: Cây view for six tree catalogs (accounts and cost centres default to Cây), number column, server `number` and `values` on the tree API, Công dụng combobox; toolbar follows table.md; tests `tests/client/catalog-tree-model.test.ts`, `tests/server/accounting-setup.test.ts`.
- 2026-11-28 Dữ liệu mẫu dev: lệnh `pnpm nocobase app dev seed-accounting --confirm-dev` (`cli/commands/dev/`) nạp qua service cây trung tâm chi phí, năm tài chính 2025 và 2026, 6 ngân hàng, 3 tài khoản ngân hàng, hình thức và điều khoản thanh toán, các cây nhóm khách, khu vực, nhóm nhà cung cấp, nhóm hàng, 40 khách, 20 nhà cung cấp, 44 mặt hàng, 3 bảng giá; chạy lại không tạo trùng; test `tests/cli/seed-accounting.test.ts`.
- 2026-11-28 U1b: Cây của sáu danh mục dạng cây nay do `DataTable` vẽ (prop `tree`), bỏ lưới tự vẽ; Cây và Bảng cùng thanh công cụ (kiểm 1440/1024/768/390), "Mở hết/Gập hết" thành nút biểu tượng ở tiêu đề cột Tên; sửa gốc tiêu đề bị cắt (cột không sắp xếp không được đo, bấm mép cột không kéo vẫn lưu độ rộng, font về trước khi đăng ký) và chia bề rộng dư cho các cột trước ô đệm (`growColumns`, table.md "Bề rộng dư"); luật ở `.agents/rules/components.md` mục "Owner's review of 2026-11-28"; test `data-table-tree`, `catalog-tree-page`, `data-table-grow`, `table-wide-headings`.
- 2026-11-28 U2: trình sửa dòng dùng chung `LinesEditor` thay `PriceLinesEditor`, nhập được thật cho năm danh mục (mẫu điều khoản thanh toán, mẫu thuế bán, mẫu thuế mua, mẫu thuế theo mặt hàng, hình thức thanh toán); gỡ cờ `pending: 'U2'`, menu và thẻ trang chủ hiện lại. `ChoiceField` đổi theo số giá trị và độ dài nhãn (Có/Không là công tắc, 2-3 nhãn ngắn là nút liền chỉ khi vừa chỗ, tới 8 giá trị là Select mở dưới ô, nhiều hơn là Combobox có ô tìm); `depends_on`, `mandatory_depends_on`, `read_only_depends_on` thành dữ liệu (`conditions.ts`) dùng chung cho form, dòng và kiểm trước khi lưu; server đã kiểm lại (tổng tỷ lệ 100, dòng thuế tham chiếu, thuế gồm trong giá, trùng điều khoản) và nay lấy ô theo `fetch_if_empty`, và một ô Có/Không gửi `null` nhận mặc định (trước là lỗi 500). Bảng Tài khoản mặc định không cuộn ngang ở 1440 và 1024; ô ngày của form là DatePicker; ô khoá sau khi tạo (`lockedOnEdit`) cho số trung tâm chi phí và ngày của năm tài chính. Lệch so với `accounting-ui.md` mục 2: chi tiết dòng mở ngay dưới dòng, không mở hộp thoại; `category`/`addDeductTax` của mẫu thuế mua nằm trong chi tiết dòng (chín cột không vừa 976 px); `credit_days` và `credit_months` gộp một cột luân phiên theo `due_date_based_on`. Chưa làm: ô `partyType`/`party` của tài khoản ngân hàng (cần endpoint options cho liên kết động); bảng con của khách, nhóm khách, nhà cung cấp, mặt hàng, nhóm hàng (hạn mức, tài khoản theo công ty, mặc định mặt hàng) thuộc U3. Dữ liệu mẫu dev đã đủ từ trước (hình thức thanh toán có tài khoản, mẫu điều khoản, mẫu thuế); lệnh `seed-accounting` chạy lại không tạo gì mới. Luật mới ở `.agents/rules/components.md` mục "Owner's review of 2026-11-28 (U2)".
- 2026-11-28 U3: ô kế toán một dòng của khách, nhóm khách, nhà cung cấp, nhóm nhà cung cấp, mặt hàng, nhóm hàng thành ô thường (`LinesSpec.single`) có chữ thừa hưởng từ route `GET /api/accounting/inherited`; bảng hạn mức công nợ và bảng thuế mặt hàng nhập được; tài khoản ngân hàng có liên kết động `partyType`/`party` (route `.../options/:field/linked`); sửa lỗi U2: cột bảng chọn theo bề rộng thật, thẻ dòng đã lưu thu gọn, chữ gợi ý theo nhãn, cột liên kết là chữ số hiệu trước, không còn chip.
- 2026-11-28 B4 (server): bảng `glEntries`, `paymentLedgerEntries` (migration `202611281000_accounting_ledger`) và cột `enableImmutableLedger` của thiết lập; đường ghi sổ `PostingService` đúng thứ tự accounting.md 3.5 (khai báo `accounting` trên loại chứng từ, cổng trong `afterTransition`, ghi nền qua `postingStatus`, huỷ thường và huỷ sổ bất biến, sổ công nợ ký dấu, số còn nợ tính lại), chỗ cắm `PostingGuards` cho B8/giai đoạn 2-3, `GL_LEDGER` thay `NO_LEDGER`, gộp tài khoản chuyển dòng sổ; API số dư theo nút cây và xem trước bút toán. Chưa loại thật nào khai `accounting` (B5 trở đi). Chi tiết ở `.agents/rules/accounting.md`.
- 2026-11-28 B4 (PostgreSQL): bộ test sổ cái chạy thật trên PostgreSQL 16 (container dùng một lần), cả process, approval, accounting-setup. Tìm ra một lỗi của mã B4: `writeOutstanding` ghi `CASE id WHEN ? THEN ?` nên PostgreSQL gán chữ vào cột số (`column "outstanding" is of type numeric but expression is of type text`) và mọi lần ghi sổ có trả tiền cho hoá đơn hỏng; đã thêm `CAST(? AS NUMERIC)` trên PostgreSQL. Thêm hai test chỉ chạy trên PostgreSQL: hai giao dịch thật cùng thanh toán một hoá đơn (bên sau chờ khoá 1520 ms, số còn nợ đúng) và hai chứng từ trả hai hoá đơn theo thứ tự ngược nhau năm vòng (khoá theo thứ tự khoá, không deadlock); migration kiểm hai index một phần `gle_active_*` và `down` xoá sạch. Lệnh ở `.agents/rules/accounting.md`.
- 2026-11-28 B5 (server): phiếu kế toán `journalEntry` là loại chứng từ thật đầu tiên (migration `202611281100_accounting_journal_entry`, 18 loại phiếu, ba chỗ kiểm chung một bộ luật, tham chiếu dòng với chỗ cắm `JournalReferences` cho B6, đảo bút toán một lần, ghi nền cho phiếu hơn 100 dòng, API đảo và cảnh báo, không có UI), 3 phiếu mẫu trong `seed-accounting`. Chi tiết ở `.agents/rules/accounting.md`.
- 2026-11-28 B5 sửa ba chỗ: (1) migration `202611281100_accounting_journal_entry` đưa về đúng bản đã áp lên dev (sha256 `e0e9eaa3…` khớp bảng migration), hai chỉ mục `writeOffBasedOn` và `isAdvance` sang migration mới `202611281110_accounting_journal_entry_indexes` (có `down` và test up/down), dev áp bằng `db apply`; (2) `documents-indexes` trên PostgreSQL fail ở `accounts.accountCurrency` vì trường `filterable` mà không có chỉ mục trigram: bỏ `filterable` (không danh sách nào lọc theo nó, ERPNext cũng không); (3) lỗi luật mang mã lý do và ô: `metadata.location` ở mọi lỗi `DocumentError` có `field`, bước duyệt trả `ACCOUNTING_JE_*` kèm `field` thay vì `RULE_REJECTED` (giao diện U5 dùng để hiện lỗi ngay ở ô).
- 2026-11-28 U4: Cài đặt kế toán có bốn tab. Công ty và Thiết lập xếp lại theo `accounting-fields/khai-bao.md`; ô tài khoản chỉ nhận tài khoản lá, lọc theo loại gốc và công dụng như `setup_queries` của ERPNext, hiện "số hiệu tên"; thanh lưu nổi hiện khi có thay đổi, rời tab khi chưa lưu thì hỏi. Tab Khoá sổ mới (ngày khoá, vai trò được ghi; mở lại kỳ thì hỏi; chỉ nhập và lưu, kiểm khi ghi là việc của B8), server đã có sẵn hai trường nên không thêm migration. Tab Sơ đồ tài khoản có xem trước: chọn mẫu hoặc tệp CSV/Excel, thấy cây sẽ tạo và lỗi theo dòng (bấm lỗi nhảy tới dòng) trước khi nạp; API mới `GET charts/status`, `GET charts/sample`, `POST charts/preview`, `POST charts/preview-upload`, `GET company/suggestions` (`server/accounting/chart-preview.ts`, dùng chung luật với bước nạp nên xem trước không thể nói được khi nạp từ chối); đã có bút toán thì không nạp lại, như ERPNext. Kiểm 4 bề rộng 1440/1024/768/390 trên dev (tab Sơ đồ dùng trạng thái giả `hasEntries=false` ở trình duyệt vì dev đã có bút toán; không gửi yêu cầu nạp nào). Test `tests/server/accounting-chart-preview.test.ts`.
- 2026-11-28 B6a: gói nội bộ `@erp2/accounting-calc` (`packages/accounting-calc`, TypeScript thuần, dùng được ở client lẫn server) là nơi duy nhất tính tiền, thuế, tổng và lịch thanh toán của hoá đơn, port từ `taxes_and_totals.py` và `payment_schedule.py` đúng thứ tự `_calculate` (năm kiểu thuế, thuế gồm trong giá, thuế theo mặt hàng, chiết khấu thêm rồi tính lại, làm tròn, cột `base_*`, `stock_qty`, tạm ứng và số còn nợ). 36 ca hoá đơn, 13 ca lịch và 1116 phép làm tròn do chính ERPNext tính (dựng trong bộ nhớ, không lưu), khớp từng số. Hai chỗ chưa chốt: cách làm tròn VND (`bankers` đang là mặc định, theo máy ERPNext tham chiếu) và phần lệch làm tròn của lịch thanh toán (ERPNext để lệch rồi tự từ chối hoá đơn; gói mặc định dồn vào dòng cuối). Chi tiết ở `.agents/rules/accounting.md`. Chưa có loại chứng từ hoá đơn (B6b).
- 2026-11-28 U5: khung chứng từ kế toán `client/components/accounting-document/` (tab Bút toán xem trước và bút toán thật, hộp "Ghi sổ?" kèm cảnh báo, huy hiệu trạng thái ghi sổ, ghi chú khi huỷ) và màn phiếu kế toán `client/pages/accounting/journal/` (danh sách, ngăn Chi tiết/Bút toán/Nhật ký, form đủ trường GĐ1 dùng `CatalogFields` và `LinesEditor`, tổng Nợ/Có/chênh lệch luôn hiện, lỗi luật hiện đúng ô nhờ `metadata.location`, đảo bút toán hộp `sm`, huỷ, dải Liên quan), menu "Chứng từ" đầu phân hệ Kế toán; server thêm `GET /accounting/ledger/entries/:type/:id`, `GET /accounting/journalEntries/:id/reversal` và liên kết động cho ô của dòng. Việc kèm: kiểm khoảng giá thuần của dòng thuế mặt hàng ở client (chỉ mặt hàng, như `item.py`). Nút "Xác nhận" ở lại khi luật chặn bước (có `gate`), bấm thì lỗi hiện đúng ô. Test `tests/client/accounting-document.test.ts`, `tests/server/accounting-journal-entry.test.ts` (test mới cuối file). Luật mới ở `.agents/rules/components.md` mục "Accounting documents (U5)".
