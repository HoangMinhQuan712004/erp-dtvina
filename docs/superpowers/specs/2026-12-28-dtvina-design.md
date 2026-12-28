# Thiết kế: phần mềm quản lý DT Vina trên lõi core_erp

Ngày 28/12/2026. Chủ dự án đã duyệt 28/12/2026. Đã qua một lượt rà soát độc lập. Chưa có mã nào được viết.
Tài liệu kèm: `2026-12-28-dtvina-khao-sat-demo.md` (màn, trường, công thức của demo), `2026-12-28-dtvina-khao-sat-loi.md` (lõi có gì, chỗ nối).

## 1. Mục đích

DT Vina là xưởng cơ khí chính xác, làm theo đơn đặt hàng. Họ cần một phần mềm chạy thật cho đường đi: khách hỏi giá → báo giá → hợp đồng → đơn hàng → sản xuất → mua vật tư → xuất hàng → thu tiền. Bản demo HTML đã cho thấy giao diện mong muốn nhưng chỉ có dữ liệu giả.

**Xong nghĩa là:** các màn trong mục 4 chạy trên máy chủ và cơ sở dữ liệu thật, nhìn và thao tác như demo, số liệu giữa các màn khớp nhau, và đủ các mục của phụ lục kỹ thuật (mục 10).

**Không làm:**
- Không sửa kho lõi (`erp-qt-mold`, `erp-core`) và không đẩy gì lên đó.
- Không có màn phiếu giao hàng, hóa đơn bán, trả hàng bán, thu tiền kiểu lõi; phiếu nhận hàng, hóa đơn mua, trả tiền, trả hàng mua kiểu lõi; phiếu công đoạn, phiếu tiêu hao; lô hàng; điều chuyển, vị trí tài sản. Thẻ tài sản của lõi chỉ hiện dưới tên Danh sách máy.
- Không có trả hàng một phần. Hàng bị trả thì hủy phiếu xuất/nhập rồi lập lại theo số đúng. Lõi có sẵn phần trả hàng nên sau này cần thì mở thêm được.
- Không làm phân hệ Nhân sự (hồ sơ, tuyển dụng, chấm công, tính lương, KPI).
- Không làm hóa đơn điện tử, kế toán tổng hợp, ứng dụng trên App Store/Google Play.
- Không có màn Tổng quan thiết bị, kho phôi dư (DC), cấp phát dụng cụ riêng của demo: phần Kho theo lõi.

**Hỏng nếu:** hai màn hiện hai con số khác nhau cho cùng một thứ (demo đang bị: bốn công thức công nợ, ba cách tính giá vốn); hoặc người dùng bị lòi ra các phiếu đã yêu cầu bỏ; hoặc bản lõi mới không gộp vào được nữa.

## 2. Các cách đã cân nhắc

| Cách | Được | Mất |
|---|---|---|
| **A. Lớp DT Vina đặt trên lõi, phiếu của lõi chạy ngầm (chọn)** | Tồn kho, tiến độ đơn, công nợ, giá vốn dùng phần đã có. Chủ dự án hỏi "tạo 1 extension ghi đè lên được không": đây là cách đó | Vẫn cần vài dòng nối trong bản sao; phải che kín các phiếu ngầm |
| B. Tắt hẳn các phiếu, tự viết sổ kho và sổ nợ | Không có phiếu ngầm | Viết lại phần khó nhất của lõi; dễ sai số |
| C. Lõi Python của mh | Python | Chủ dự án đã chọn lại core_erp |

Lõi không cho gói chứa cả một phân hệ nằm ngoài ứng dụng, nên "extension" ở đây là thư mục riêng trong bản sao, không phải gói cài thêm.

## 3. Kiến trúc

### 3.1 Kho mã
- Dự án mới: `E:/dtvina/erp-dtvina`, tách từ `erp-qt-mold` ở `688576ff`, giữ lịch sử git để sau này gộp được bản lõi mới. Tên thư mục không dấu, vì thư mục demo có dấu kiểu tách rời làm hỏng công cụ dòng lệnh.
- Kho GitHub riêng tư chỉ tạo khi chủ dự án cho phép. Cần trong đợt 0 (mục 8), và hợp đồng cũng đòi kho riêng tư.
- Dọn dấu vết Quốc Thắng: tên, logo, nhóm hàng Khuôn/Sơn/Nhựa, đơn vị Phuy. Migration cũ của Quốc Thắng để nguyên (đã vào lịch sử, không tác dụng khi công ty chưa khai).
- Giữ cài đặt Windows đang dùng: `core.protectNTFS=false`, bỏ `/storage/ui-workflow/` khỏi sparse-checkout.

### 3.2 Lớp DT Vina
```
server/project/dtvina/<phân hệ>/     dịch vụ, khai báo loại, đường API
client/project/dtvina/<phân hệ>/     màn hình, thành phần
client/project/dtvina/shell/         khung menu kiểu demo
client/theme/themes/dtvina.css       màu, bo góc, phông
database/main/migrations/*_dtv_*.ts  chỉ tạo bảng dtv*
tests/{server,client}/project-dtv-*  test của lớp này
```
- Mọi khóa, bảng, tên đường dẫn, chuỗi chữ của lớp này mang tiền tố `dtv`.
- **Không thêm cột vào bảng lõi.** Dữ liệu thêm (bản vẽ, dung sai của sản phẩm; thông số máy…) nằm ở bảng 1-1 riêng.
- Chỗ nối trong tệp lõi: tối đa 16 tệp, mỗi tệp 1–5 dòng, đánh dấu `Project edition: dtvina`. Danh sách ở mục 4.4 của bản khảo sát lõi. Vượt con số này phải ghi quyết định vào sổ.
- Màn lõi cần đổi giao diện thì thay bằng `client/route-overrides.ts`, không sửa màn gốc.

### 3.3 Phiếu chạy ngầm
Người dùng chỉ thấy **Phiếu nhập kho** và **Phiếu xuất kho**. Một dịch vụ duy nhất của DT Vina, `dtvGoodsFlow`, tạo và duyệt các phiếu lõi trong cùng một giao dịch:

| Người dùng bấm | Máy ghi ngầm | Kết quả thấy được |
|---|---|---|
| Đơn mua → Nhập kho (được nhập từng phần) | nhận hàng + hóa đơn mua của lõi | tồn tăng, đơn mua cập nhật "đã nhập", nợ nhà cung cấp tăng |
| Đơn hàng → Xuất kho (được xuất từng phần) | giao hàng + hóa đơn bán của lõi | tồn giảm, đơn cập nhật "đã giao", nợ khách tăng |
| Lệnh sản xuất → nhập sản lượng | phiếu công đoạn của lõi | tiến độ lệnh, sản lượng từng người |
| Nhận hàng gia công ngoài | hóa đơn mua dịch vụ của lõi, theo số đạt | nợ đơn vị gia công tăng |
| Nhập kho không qua đơn mua | có chọn nhà cung cấp: hóa đơn mua như trên; không chọn: phiếu nhập kho thường | tồn tăng, có nợ nếu chọn nhà cung cấp |
| Hủy phiếu nhập/xuất | hủy các phiếu ngầm tương ứng | tồn, nợ, tiến độ trở lại như trước |
| Phiếu thu/chi có khách hoặc nhà cung cấp | phiếu thanh toán của lõi | nợ giảm |

- Đọc mã cho thấy làm được: lõi cho nhiều phiếu nằm chung một giao dịch (`documents.join`, `server/documents/service.ts:732`) và cho máy chủ tự ghi loại phiếu đang đóng (`asSystemWrite`, lõi đang dùng cho bút toán kế toán). Chưa chạy thử; đợt 0 phải chứng minh.
- Hóa đơn của lõi có chế độ tự ghi kho (`updateStock`), nên một phiếu ngầm có thể đủ cho cả tồn, tiến độ và nợ. Bên mua, giá mua gần nhất chỉ đọc từ phiếu nhận hàng, nên lớp DT Vina tự đọc giá này từ hóa đơn. Đợt 0 chốt một hay hai phiếu theo test ở mục 8.
- Ba bẫy phải có test: loại đã đóng không đọc được qua dịch vụ chứng từ (đọc bằng truy vấn riêng); cổng giao việc của lõi có thể từ chối (`WORK_NOT_ASSIGNED`); quy trình duyệt gắn vào phiếu ngầm làm phiếu treo, nên dịch vụ phải kiểm trạng thái cuối và hoàn tác nếu chưa duyệt xong.
- Hỏng giữa chừng thì không phiếu nào được ghi. Bấm hai lần không tạo hai phiếu.
- Quyền xét trên hành động DT Vina (được nhập kho, được xuất kho); nhật ký ghi tên người bấm. Các phiếu ngầm không hiện ở menu, tìm kiếm, nút, liên kết, danh sách quyền, thông báo, Excel hay mẫu in.
- Mở thẳng đường dẫn của phiếu ngầm thì báo không có trang.

### 3.4 Một con số, một nơi tính
Mỗi số sau có đúng một hàm ở máy chủ, mọi màn gọi chung: doanh thu, giá vốn, lãi gộp, phải thu, phải trả, đã thu/đã trả của đơn, tồn dùng được, vật tư thiếu, giá thành kế hoạch, giá thành thực tế, tiến độ lệnh, hiệu suất máy, tồn quỹ. Trình duyệt không tự tính lại.

## 4. Màn hình

"Lõi" = dùng dữ liệu và nghiệp vụ của lõi, thay giao diện. "Mới" = làm mới. Trường và cột theo bản khảo sát demo, trừ chỗ ghi khác.

| Menu | Màn | Nền | Ghi chú |
|---|---|---|---|
| Tổng quan | Kinh doanh, Tài chính, Kho, Sản xuất | Mới | Bỏ thẻ Nhân sự |
| CRM | Khách hàng | Lõi | Thêm nhóm, khu vực, hạng, người phụ trách |
| | Lịch làm việc | Mới | Tháng/tuần/danh sách; tự tạo lịch hẹn tiếp |
| | Sản phẩm | Lõi (mặt hàng) | Bảng thêm: bản vẽ, phiên bản, vật liệu, dung sai, độ nhám, độ cứng, bề mặt; đính kèm tệp thiết kế |
| | Tính giá thành | Mới | Nguyên liệu, nhân công, khấu hao, quản lý |
| | Báo giá | Lõi | Thanh kéo % lãi; báo giá lại theo cách của lõi |
| | Hợp đồng | Mới | Lưu dòng hàng riêng; in tiếng Việt và tiếng Anh |
| | Đơn hàng | Lõi | Nút Đẩy sản xuất, Xuất kho; in đơn, biên bản giao hàng |
| Sản xuất | Kế hoạch sản xuất | Lõi (lệnh ở trạng thái nháp) | Kế hoạch nguyên liệu, tạo đề xuất mua khi thiếu |
| | Lệnh sản xuất | Lõi | Thẻ bước nằm ngang như demo; lấy vật tư, hoàn nhập, nhập thành phẩm; tem QR |
| | Lịch Gantt | Mới | Theo thời gian, theo máy, theo người; kéo thả bước chưa làm; xếp lại lịch |
| | Gia công ngoài | Mới | Gửi, nhận nhiều đợt, hàng hỏng tạo phiếu lỗi, ghi nợ đơn vị gia công |
| | Giá thành sản xuất | Mới | Theo sản phẩm, lệnh, đơn hàng |
| | Thiết kế sản xuất | Lõi (công đoạn, quy trình) | Thêm đơn giá khoán, phút chuẩn, bù hao |
| | Định mức BOM | Lõi | |
| | Sản lượng công nhân | Mới | Lọc, so sánh theo người và ca; tên người ghi ở lớp DT Vina vì lõi để trống |
| | Bảng lương tải lên | Mới | Chỉ lưu và xem tệp Excel đã tính sẵn |
| Máy móc | Danh sách máy | Lõi (thẻ máy + trạm) | Bảng thêm: công suất/giờ, nguyên giá, khấu hao; thẻ hiệu suất OEE |
| | Bảo trì, sửa chữa | Lõi (bật lại) | |
| | Linh kiện máy | Lõi (mặt hàng) + bảng thêm | Tồn đi qua sổ kho, không có sổ riêng như demo |
| Chất lượng | Phiếu KCS, Lỗi sản xuất, Báo cáo lỗi, Báo cáo thiệt hại | Mới | Phiếu kiểm của lõi không gắn được với lệnh và công đoạn nên không dùng |
| Kho | Tồn kho, phiếu kho, kiểm kê, kho, báo cáo | Lõi | Bỏ lô. Có kho nguyên liệu, bán thành phẩm, thành phẩm, vật tư tiêu hao, công cụ dụng cụ, linh kiện |
| Mua hàng | Đề xuất mua, PO, Nhà cung cấp | Lõi | Duyệt đề xuất; tách PO theo nhà cung cấp |
| Tài chính | Phiếu thu, Phiếu chi | Mới | Phiếu chi: chờ duyệt → đã duyệt → đã chi |
| | Công nợ, Sổ quỹ và dòng tiền | Mới | Tuổi nợ, dự báo theo tuần |
| Hệ thống | Người dùng, vai trò, nhật ký, đánh số, quy trình duyệt, mẫu in | Lõi | |

**Danh mục mới dùng chung:** người lao động (mã, tên, tổ, tài khoản nếu có), tổ sản xuất, ca làm. Chỉ để gán việc và tính sản lượng, không phải hồ sơ nhân sự.

**Hai màn Sản lượng công nhân và Bảng lương tải lên** được giữ vì phụ lục hợp đồng có ghi. Đây là đề xuất, chủ dự án chưa trả lời; nếu bỏ thì bỏ đúng hai dòng này.

## 5. Luật nghiệp vụ

1. **Nợ khách** phát sinh khi xuất kho, theo giá trên đơn gồm VAT. Hạn = ngày xuất + số ngày nợ của khách. Tiền thu trước khi xuất là khách trả trước, tự trừ khi xuất. Tiền cọc của hợp đồng nào chỉ trừ cho đơn của hợp đồng đó. (Demo tính nợ ngay khi tạo đơn: không theo.)
2. **Nợ nhà cung cấp** phát sinh khi nhập kho, hoặc khi nhận hàng gia công ngoài đạt. Hạn = ngày nhập + số ngày nợ. Nợ đầu kỳ dùng màn nhập nợ đầu kỳ của lõi.
3. **Mọi khoản tiền đi qua phiếu thu/phiếu chi.** Đơn hàng, hợp đồng, PO chỉ mở phiếu điền sẵn, không có ô "đã thu/đã trả" gõ tay.
4. **Quỹ** tách tiền mặt và từng tài khoản ngân hàng, mỗi quỹ có số dư đầu nhập trong Hệ thống. Tồn quỹ = số đầu + thu − chi đã chi.
5. **Không xuất vượt tồn.** Không giao vượt số đặt, không nhập vượt PO nếu không có quyền riêng.
6. **Doanh thu, giá vốn, lãi gộp** ghi vào ngày xuất kho, chưa VAT. Giá vốn là giá bình quân trong kho; khi nhập thành phẩm, giá đó gồm vật tư, tiền khoán, giờ máy và gia công ngoài của lệnh. Giá trị đơn đặt là số riêng, luôn ghi rõ tên "giá trị đơn".
7. **Lệnh từ đơn hàng:** mỗi dòng một lệnh; hạn lệnh = ngày giao trừ 3 ngày (chỉnh được). Hủy lệnh thì trả lại số đã đẩy.
8. **Lệnh:** nháp (kế hoạch) → phát hành → đang làm → tạm dừng → hoàn thành. Nhập thành phẩm nhiều lần được. Không hoàn thành khi công đoạn chưa ghi đủ.
9. **Sản lượng theo người** lấy số ghi thật cho từng người; không ghi thì chia đều và đánh dấu "chia đều".
10. **Giá thành kế hoạch** theo công thức demo; các hằng số (điện, nước, mặt bằng, % quản lý, đơn giá giờ máy) chuyển vào thiết lập.
11. **Giá thành thực tế của lệnh** = vật tư thực dùng + tiền khoán + gia công ngoài + giờ máy × đơn giá giờ máy. Đơn giá giờ máy gồm khấu hao và mức điện, bảo trì trong thiết lập. Chi phí chung (phiếu chi quản lý, **không** gồm khấu hao để khỏi tính hai lần) phân bổ theo giờ máy của tháng, hiện ở dòng riêng "lãi sau chi phí chung", ghi "tạm tính" cho tới hết tháng. Không cộng lương ngày công toàn xưởng như demo.
12. **Phiếu KCS không đạt** thì cảnh báo và chặn nhập thành phẩm của lệnh, người có quyền duyệt cho qua được.
13. **Thiệt hại** tính theo bảng của demo, bỏ khoản phôi dư; tỉ lệ phạt trễ lấy từ thiết lập. Tỉ lệ lỗi = số lỗi / tổng số làm ra (demo cộng lỗi hai lần).
14. **OEE** = thời gian chạy × hiệu suất × chất lượng, công thức demo, giờ ca lấy từ danh mục ca.
15. **Duyệt** báo giá, đề xuất mua, PO, phiếu chi dùng quy trình duyệt của lõi, đặt theo vai trò và hạn mức tiền.
16. **Giá và chi phí** chỉ người có quyền xem mới thấy, ở cả màn hình, Excel và bản in.

## 6. Giao diện

Theo demo: nền `#f5f5f7`, thẻ trắng bo 14px, màu nhấn `#0071e3`, menu trái 252px một cột có nhóm mở/đóng, tiêu đề trang lớn, thẻ số liệu, bảng một dòng công cụ, xem chi tiết bằng ngăn kéo bên phải, tạo/sửa bằng hộp thoại giữa. Biểu đồ dùng ECharts có sẵn, chỉnh giống demo.

Khác demo có chủ ý:
- Chữ liên kết dùng `#0066cc`, vì `#0071e3` trên nền xám không đủ độ tương phản.
- Có bản điện thoại, vì hợp đồng ghi có web app cho tác vụ trên điện thoại: menu thu gọn; xem danh sách, nhập sản lượng, duyệt, lịch làm việc dùng được ở bề ngang 390px. Gantt và bảng giá thành chỉ cần xem được.
- Không hiện dòng chữ NocoBase: chủ dự án cho biết đã mua bản thương mại.
- Giao diện tiếng Việt. Khóa chữ tiếng Anh, Trung vẫn khai vì test của lõi đòi.

## 7. Các đợt làm

Mỗi đợt kết thúc bằng bản chạy được trên máy, ảnh màn hình và số test, gửi chủ dự án xem rồi mới sang đợt sau.

| Đợt | Nội dung | Xong khi |
|---|---|---|
| 0. Nền | Tạo dự án, bỏ dấu Quốc Thắng, menu và màu DT Vina, che màn, thử nghiệm phiếu ngầm | Đăng nhập thấy menu DT Vina; nhập và xuất kho ngầm qua hết test mục 8, kể cả trên PostgreSQL; không thấy màn đã bỏ |
| 1. CRM | Khách, lịch, sản phẩm, BOM, công đoạn, tính giá, báo giá, hợp đồng, đơn hàng | Đi từ khách mới tới đơn hàng, in được báo giá và hợp đồng |
| 2. Mua hàng, kho | Đề xuất, PO, nhà cung cấp, kho, xuất hàng cho đơn | Mua – nhập – xuất, tồn và nợ đúng |
| 3. Sản xuất | Kế hoạch, lệnh, sản lượng, Gantt, gia công ngoài | Đơn hàng làm xong tới nhập thành phẩm |
| 4. Tài chính | Thu, chi, công nợ, sổ quỹ, dự báo | Số khớp với đơn, PO, gia công |
| 5. Máy, chất lượng | Máy, bảo trì, linh kiện, OEE, KCS, lỗi, thiệt hại | |
| 6. Tổng hợp | Giá thành sản xuất, tổng quan, sản lượng công nhân, bảng lương tải lên | Mọi con số trên tổng quan bấm vào ra chứng từ gốc |
| 7. Giao hàng | Vai trò mẫu, nhập dữ liệu đầu, tài liệu, bộ cài, sao lưu, nghiệm thu nội bộ | Đủ mục 10 |

## 8. Kiểm tra

Bộ test bắt buộc cho phiếu ngầm (đợt 0, chạy trên SQLite và PostgreSQL):
- Nhập 40/100 rồi 60/100: tồn, "đã nhập", "đang về", nợ, giá bình quân đúng sau mỗi lần; đơn mua tự hoàn thành.
- Xuất từng phần cho đơn: như trên; "tồn dùng được" không trừ hai lần.
- Thu trước 30% rồi xuất đủ: nợ còn 70%.
- Hủy lần nhập/xuất cuối: mọi số trở lại.
- Hai người cùng bấm, và một người bấm hai lần: chỉ một phiếu.
- Hỏng ở bước hai: không còn gì của bước một.
- Người không có quyền: bị từ chối. Tìm kiếm, menu, đường dẫn trực tiếp: không lộ phiếu ngầm.

Cách chạy trên máy này (7,7 GB RAM): mỗi lúc một việc nặng, test theo tệp bị ảnh hưởng, không build trên máy. Build, kiểm kiểu toàn bộ và test PostgreSQL chạy ở GitHub Actions, phải dựng mới vì lõi không có sẵn. Vì vậy cần kho GitHub riêng trong đợt 0; test "hai người cùng bấm" chỉ có giá trị trên PostgreSQL. Mỗi task do một AI làm, một AI khác rà soát.

## 9. Rủi ro

| Rủi ro | Cách xử lý |
|---|---|
| Phiếu ngầm không ghép được trong một giao dịch | Thử ở đợt 0, trước khi làm màn nào dựa vào nó. Hỏng thì báo chủ dự án chọn lại |
| Khối lượng làm mới lớn so với thời hạn khoảng ba tháng | Làm theo đợt; đợt 1–4 là đường chính, làm trước |
| Lõi đổi rất nhanh | Gộp bản lõi mới giữa hai đợt, không gộp giữa đợt. Tài khoản hiện không xem được `thonglv111/erp-core`, cần người giữ lõi cấp quyền đọc; trước đó lấy qua `erp-qt-mold` |
| Các gói NocoBase còn là bản thử nghiệm | Khóa phiên bản, chỉ nâng khi có lý do |
| Ổ C: còn 1,4 GB, E: còn 13 GB | Bản sao cần dưới 1 GB cộng thư viện; đo trước khi cài, không cài nếu C: dưới 2 GB |

## 10. Đối chiếu phụ lục kỹ thuật

| Mục hợp đồng | Nơi đáp ứng |
|---|---|
| 1 Kinh doanh | CRM (đủ 7 màn), BOM, Phiếu thu |
| 2 Sản xuất | Kế hoạch, Lệnh, Thiết kế sản xuất, Gantt, Giá thành |
| 3 Chất lượng | 4 màn Chất lượng; truy ngược từ lỗi về lệnh, công đoạn, máy, người, vật tư |
| 4 Kho | Kho theo lõi, cảnh báo dưới định mức |
| 5 Mua hàng | Đề xuất, PO, Nhà cung cấp, Công nợ, Phiếu chi |
| 6 Máy móc | Máy, Bảo trì, OEE, Linh kiện |
| 7 Tài chính | Thu, Chi, Sổ quỹ, Dự báo theo tuần |
| 8 Nhân sự | Sản lượng công nhân, Bảng lương tải lên |
| 9 Phân quyền | Hệ thống: vai trò, quyền theo màn, phạm vi dữ liệu, nhật ký |

## 11. Còn cần biết, không chặn đợt 0–1
Từ chủ dự án: hợp đồng ký ngày nào, khách đã duyệt bản demo chưa, giữ hay bỏ hai màn nhân sự. Nếu mọi thứ phải giao cùng một ngày thì đợt 5–6 cần rút gọn hoặc làm song song.
Từ khách: Hạn mức duyệt chi và người duyệt; số dư quỹ và công nợ đầu kỳ; hằng số giá thành; danh sách máy, công nhân, ca; mẫu báo giá, hợp đồng, phiếu đang dùng; máy chủ.

## 12. Để người làm tự quyết
Tên bảng và API trong tiền tố `dtv`, cách chia thành phần giao diện, thư viện kéo thả cho Gantt (ưu tiên tự viết hoặc dùng thứ đã có trong lõi; cần tải gói mới thì xin phép trước).
