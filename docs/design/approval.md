# Thiết kế bộ duyệt dùng chung

Trạng thái: đã làm cả server và giao diện (giai đoạn 9, 2026-11-21, xem build-decisions.md "Bộ duyệt: phần server" và
"Bộ duyệt: giao diện"). Chủ dự án đã chốt hướng ngày 2026-11-20.

App cần **một bộ duyệt dùng chung cho mọi loại chứng từ**, đáp ứng được:

- duyệt nhiều cấp, có điều kiện riêng cho từng cấp;
- nhiều người cùng duyệt;
- thêm người duyệt, chuyển người duyệt;
- từ chối thì trả về đúng chỗ cần sửa.

Bộ duyệt **không dùng plugin duyệt thương mại** của NocoBase. Nó xây trên bộ máy vòng đời sẵn có `@nocobase/lifecycle`.

Liên quan: [record-page.md](record-page.md) (tiến trình duyệt hiện ở cột phải và mục Hoạt động), [table.md](table.md)
(kiểu bảng chung), [sidebar.md](sidebar.md) (Hộp thư, nơi chứa việc duyệt).

## Hai tầng

| Tầng                | Ai định nghĩa              | Nội dung                                                                                                                                                                                              |
| ------------------- | -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trạng thái chứng từ | lập trình viên, trong code | Phần duyệt giống nhau ở mọi loại: Nháp → Đang duyệt → Đã duyệt; nhánh phụ Bị trả lại và Đã huỷ. Phần thực hiện sau Đã duyệt riêng từng loại, xem [process.md](process.md#hai-phần-của-một-quy-trình). |
| Luồng duyệt         | quản trị, trên giao diện   | Chuỗi các cấp duyệt của từng loại chứng từ, chạy trong lúc chứng từ ở trạng thái "Đang duyệt".                                                                                                        |

```text
            Gửi duyệt                                   cấp cuối duyệt xong
  [Nháp] ─────────────► [Đang duyệt] ────────────────────────────────────► [Đã duyệt]
    ▲                    │    ▲  │  bên trong: cấp 1 → cấp 2 → … (luồng duyệt)
    └───── Rút lại ──────┘    │  │ từ chối, trả về người gửi
                    Gửi duyệt │  ▼
                             [Bị trả lại]   sửa thẳng ở đây, không về Nháp
  Đang duyệt, Bị trả lại, Đã duyệt (và Tạm dừng ở phần thực hiện) → Huỷ → [Đã huỷ]; Nháp chỉ Xoá
  Huỷ chỉ khi chưa có chứng từ phía dưới còn hiệu lực (process.md, mục Huỷ, Đóng, Xoá)
  Đang duyệt → Từ chối ở cấp đặt "kết thúc luôn" → [Đã huỷ]
```

Hướng dẫn chung của app dặn giữ cấu trúc quy trình trong code. Ở đây chỉ trạng thái chứng từ giữ trong code. Chuỗi cấp
duyệt là thứ thay đổi thường xuyên nhất nên để quản trị tự cấu hình. Chứng từ đang chạy vẫn an toàn nhờ chụp lại luồng
lúc gửi duyệt (xem dưới).

## Khái niệm

- **Luồng duyệt.** Mỗi loại chứng từ có thể có nhiều luồng (xem "Chọn luồng theo điều kiện"). Mỗi lần quản trị lưu
  một luồng là tạo một phiên bản mới của luồng đó.
- **Cấp duyệt.** Một bước trong luồng, có điều kiện vào cấp và một hoặc nhiều nhóm duyệt. Các cấp đi lần lượt.
- **Nhóm duyệt.** Một tập người duyệt trong cấp, có nguồn người duyệt và cách quyết riêng. Các nhóm trong cùng cấp chạy
  song song. Cấp qua khi mọi nhóm đều qua.
- **Lần duyệt.** Một lần chứng từ được gửi duyệt. Lần duyệt mang bản chụp của phiên bản luồng lúc gửi. Gửi lại sau khi
  sửa là một lần duyệt mới (vòng 2, vòng 3…). Lịch sử các vòng trước vẫn giữ.
- **Việc duyệt.** Phần việc của một người ở một cấp, trong một lần duyệt. Mỗi người chỉ có một việc trong một cấp, kể
  cả khi họ nằm trong nhiều nhóm của cấp đó. Trạng thái: Chờ, Đã duyệt, Đã từ chối, Đã
  chuyển, Không cần quyết, Đã huỷ.
  - "Không cần quyết": nhóm đã qua sớm, cấp đã kết thúc, hoặc người gửi rút lại, mà người này chưa quyết.
  - "Đã huỷ": chỉ dùng khi chứng từ bị huỷ trong lúc đang duyệt, kể cả khi bị huỷ vì một cấp từ chối với cách trả về
    "kết thúc luôn".
  - Việc hỏi ý kiến (thêm người "trước tôi") ghi kết quả Đồng ý hoặc Không đồng ý, không phải Đã duyệt hay Đã từ chối.

## Chọn luồng theo điều kiện

Một loại chứng từ có thể có nhiều luồng. Ví dụ với chứng từ loại A (tên chung):

| Thứ tự | Luồng     | Điều kiện áp dụng                    |
| ------ | --------- | ------------------------------------ |
| 1      | Luồng X   | Trường K = X                         |
| 2      | Luồng gấp | Mức độ = Gấp và Số tiền ≤ 20.000.000 |
| 3      | Mặc định  | (không điều kiện)                    |

- Khi gửi duyệt, hệ thống xét các luồng theo thứ tự từ trên xuống và dùng **luồng đầu tiên thoả điều kiện**. Quản trị
  kéo để đổi thứ tự.
- Mỗi loại chứng từ phải có đúng một luồng mặc định, không điều kiện, nằm cuối. Nhờ vậy chứng từ nào cũng có luồng để
  chạy.
- Một luồng được phép **không có cấp nào**. Luồng như vậy, hoặc luồng mà mọi cấp bị bỏ qua vì không thoả điều kiện,
  cho chứng từ sang Đã duyệt ngay khi gửi. Luồng mặc định không có cấp thì nút gửi ghi "Xác nhận". Nhờ vậy quản trị tự
  quyết loại chứng từ nào cần duyệt.
- Tên luồng đã chọn được ghi vào lần duyệt và hiện ở khối Tiến trình duyệt.
- Trong một luồng, các cấp vẫn có điều kiện vào cấp riêng. Khác biệt nhỏ, như thêm một cấp khi vượt ngưỡng tiền, thì
  dùng điều kiện vào cấp. Khác biệt lớn, như cả chuỗi người duyệt khác hẳn, thì tách thành luồng riêng.

## Cấu hình một cấp duyệt

| Mục                         | Lựa chọn                                                                                                                                                                                     |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tên cấp                     | ví dụ "Trưởng phòng", "Kế toán", "Hội đồng"                                                                                                                                                  |
| Điều kiện vào cấp           | bộ lọc trên trường của chứng từ: "Số tiền > 50.000.000", "Trường K = X", "Đơn vị = Phòng 2". Không thoả thì bỏ qua cấp này                                                                   |
| Nhóm duyệt                  | một hoặc nhiều nhóm, chạy song song; xem "Nhóm trong cấp". Cấp chỉ có một nhóm thì cấu hình như một cấp bình thường                                                                          |
| Khi từ chối thì trả về      | người gửi (mặc định); cấp ngay trước; người từ chối tự chọn một cấp đã qua; kết thúc luôn, chứng từ sang Đã huỷ                                                                              |
| Sau khi sửa và gửi lại      | duyệt lại từ cấp 1; hoặc đi thẳng tới cấp đã từ chối, giữ kết quả các cấp trước đó                                                                                                           |
| Cho thêm người duyệt        | có / không                                                                                                                                                                                   |
| Cho chuyển người duyệt      | có / không                                                                                                                                                                                   |
| Thời hạn                    | tính theo giờ đồng hồ. Quá N giờ thì nhắc. Quá M giờ thì làm một trong bốn việc: không làm gì, đẩy lên cấp trên của người duyệt (tính từ đơn vị chính của người duyệt), tự duyệt, tự từ chối |
| Không có nhóm nào còn người | khi mọi nhóm đều bị bỏ qua vì không tìm được người: báo lỗi khi gửi (mặc định), hoặc bỏ qua cấp này                                                                                          |

### Nhóm trong cấp

Mỗi nhóm có cấu hình riêng:

| Mục                        | Lựa chọn                                                                                                                                        |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Tên nhóm                   | tuỳ chọn, ví dụ "Trưởng Phòng 4", "Các phó Phòng 4"                                                                                             |
| Người duyệt                | một hoặc nhiều nguồn, xem "Nguồn người duyệt"                                                                                                   |
| Cách quyết                 | **Một người**: ai quyết trước là xong. **Tất cả**: cần đủ mọi người. **Lần lượt**: từng người theo thứ tự. **Đủ số**: N trên tổng số, ví dụ 2/3 |
| Không tìm được người duyệt | bỏ qua nhóm này (mặc định), hoặc báo lỗi khi gửi                                                                                                |

Luật của nhóm:

- **Cấp qua** khi mọi nhóm còn lại sau khi bỏ qua đều qua.
- **Cấp bị từ chối** ngay khi một nhóm không thể qua được nữa. Nhóm "Một người", "Tất cả" và "Lần lượt": một người trả lại là
  đủ (đổi 2026-12-25). Nhóm "Đủ 2/3" đã có 2 người từ chối.
  Khi đó việc của những người còn chờ trong cấp sang "Không cần quyết",
  chứng từ trả về theo cấu hình "khi từ chối thì trả về" của cấp.
- **Nhóm qua sớm** thì việc của người còn chờ trong nhóm sang "Không cần quyết". Ví dụ nhóm "Một người" đã có
  người duyệt.
- **Một người nằm trong nhiều nhóm của cùng cấp:** chỉ nhận một việc. Quyết định của họ được tính cho mọi nhóm họ thuộc.
- **Thêm, chuyển người duyệt** áp dụng trong nhóm của người làm thao tác.
- **Nhóm "Lần lượt"** chỉ giao việc cho người kế tiếp khi người trước đã duyệt. Các nhóm khác của cấp vẫn chạy song
  song.

Ví dụ: nhân viên Phòng 5 gửi. Trưởng Phòng 4 bắt buộc đồng ý, một trong các phó Phòng 4 đồng ý là đủ, trưởng Phòng 3
phải đồng ý. Sau đó tới trưởng Phòng 1.

```text
Cấp 1  (các nhóm chạy cùng lúc)
  Nhóm 1  Trưởng bậc 2           → Chi           Một người
  Nhóm 2  Phó bậc 2              → Công, Cẩm     Một người
  Nhóm 3  Trưởng của Phòng 3     → Cường         Một người
Cấp 2  Trưởng của Phòng 1        → An            Một người
```

Diễn biến:

1. Chi, Công, Cẩm và Cường nhận việc cùng lúc.
2. Công duyệt. Nhóm 2 qua, việc của Cẩm sang "Không cần quyết".
3. Cường duyệt, nhóm 3 qua.
4. Chi duyệt, nhóm 1 qua.
5. Cả ba nhóm đã qua nên cấp 1 xong, chuyển tới An.

### Nguồn người duyệt

| Nguồn                               | Cần gì                                                                                                                                                     |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Người cụ thể                        | chọn từ danh sách người dùng                                                                                                                               |
| Vai trò                             | mọi người đang giữ vai trò đó                                                                                                                              |
| Người trong một trường của chứng từ | ví dụ "Trường người dùng U"; trường kiểu người dùng trên chứng từ                                                                                          |
| Trưởng bậc N, phó bậc N             | tính theo quan hệ trực thuộc từ đơn vị ghi trên chứng từ; xem [organization.md](organization.md#cấp-trên)                                                  |
| Chuỗi trưởng đi lên                 | lần lượt trưởng bậc 1, 2, 3…, dừng sau N bậc hoặc ở một đơn vị chỉ định. Nguồn này phải đứng một mình trong nhóm, và nhóm đó luôn quyết theo kiểu Lần lượt |
| Trưởng hoặc phó của đơn vị chỉ định | ví dụ phó Phòng Kế toán                                                                                                                                    |

Nhiều nguồn trong một nhóm thì cộng lại (lấy hợp). Một nguồn có thể kèm điều kiện lọc "đồng thời giữ vai trò …" để
lấy giao, ví dụ phó Phòng Kế toán mà đồng thời giữ vai trò Kế toán trưởng. Bộ máy vòng đời hỗ trợ sẵn cách gộp này.
Người gửi luôn bị loại khỏi danh sách người duyệt.

## Luật chung (không cấu hình)

- **Không tự duyệt.** Người gửi không bao giờ nhận việc duyệt chứng từ của mình. Một cấp chỉ còn đúng người gửi thì xử
  lý như "không tìm được người duyệt".
- **Người duyệt trùng.** Một người đã duyệt ở cấp trước mà lại là người duyệt ở cấp sau thì cấp sau tự ghi "đã duyệt",
  có ghi chú "tự động, đã duyệt ở cấp trước". Cách quyết "Tất cả" vẫn cần những người còn lại.
- **Khoá nội dung.** Trong lúc Đang duyệt, nội dung chứng từ chỉ đọc. Muốn sửa thì người gửi rút lại, hoặc chờ bị trả về.
- **Rút lại.** Người gửi được rút lại khi chưa ai ở bất kỳ cấp nào quyết. Lần duyệt kết thúc, các việc còn chờ sang
  "Không cần quyết", chứng từ về Nháp.
- **Huỷ trong lúc Đang duyệt.** Lần duyệt kết thúc, mọi việc duyệt còn chờ chuyển sang Đã huỷ, chứng từ sang Đã huỷ.
- **Chụp luồng.** Lúc gửi duyệt, phiên bản luồng và danh sách người duyệt của từng cấp được chụp lại. Sửa luồng hay đổi
  người trong vai trò sau đó không ảnh hưởng lần duyệt đang chạy. Riêng thêm, chuyển người duyệt và uỷ quyền (kể cả
  chuyển các việc đang chờ) là thao tác trên chính lần duyệt nên được phép.
- **Điều kiện xét lúc nào.** Điều kiện vào cấp được xét trên nội dung chứng từ lúc gửi. Vì nội dung bị khoá trong lúc
  duyệt nên kết quả xét không đổi.

## Uỷ quyền duyệt

Người duyệt tự đặt uỷ quyền trước khi nghỉ: **từ ngày giờ A đến ngày giờ B, việc duyệt của tôi giao cho X**. Có thể
giới hạn theo loại chứng từ, ví dụ chỉ uỷ quyền chứng từ loại A.

- **Đặt ở đâu:** mục Việc duyệt trong Hộp thư có nút "Uỷ quyền". Quản trị có quyền "Quy trình: quản lý uỷ quyền" thì đặt
  hộ được ở tab Uỷ quyền của Cài đặt hệ thống → Quy trình, ví dụ khi một người nghỉ đột xuất. (Bản đầu đặt mục này
  trong tab Luồng duyệt; khi làm tách thành tab riêng, xem "Giao diện: chi tiết".)
- **Trong khoảng thời gian uỷ quyền:** việc duyệt mới giao cho người uỷ quyền sẽ tự chuyển sang X. Việc có ghi chú "uỷ
  quyền từ A" trong tiến trình và mục Hoạt động.
- **Việc đang chờ trước lúc bắt đầu:** lúc đặt uỷ quyền, người dùng chọn có chuyển luôn các việc đang chờ hay không.
- **Chỉ một bước.** Nếu X cũng đang uỷ quyền cho Y thì việc dừng ở X, không chuyển tiếp sang Y. Tránh được vòng lặp và
  việc trôi đi xa.
- **Vẫn giữ luật không tự duyệt.** Nếu X chính là người gửi chứng từ thì việc giữ lại cho người uỷ quyền.
- **Hết hạn uỷ quyền:** việc đã chuyển vẫn ở chỗ X. Chỉ việc mới mới quay về người uỷ quyền.
- **Thông báo:** báo cho X khi uỷ quyền bắt đầu. Mỗi việc được chuyển tới X cũng có thông báo.

## Thao tác của người duyệt

| Thao tác               | Hành vi                                                                                                                                                                                                                                                                                                                                 |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Duyệt                  | có thể kèm ý kiến. Cấp đủ điều kiện theo cách quyết thì sang cấp kế tiếp thoả điều kiện; hết cấp thì chứng từ sang Đã duyệt                                                                                                                                                                                                             |
| Từ chối                | bắt ghi lý do. Nếu cấp cho phép thì chọn nơi trả về. Trả về người gửi thì chứng từ sang Bị trả lại; trả về một cấp thì chứng từ vẫn Đang duyệt và việc duyệt mở lại ở cấp đó; cấp đặt "kết thúc luôn" thì chứng từ sang Đã huỷ, các việc còn chờ sang Đã huỷ. Lựa chọn này do quản trị đặt cho cấp, nên người duyệt không cần quyền Huỷ |
| Thêm người "trước tôi" | hỏi ý kiến: người được thêm chọn Đồng ý hoặc Không đồng ý kèm ý kiến. Kết quả chỉ để tham khảo; việc quay lại mình quyết tiếp                                                                                                                                                                                                           |
| Thêm người "sau tôi"   | chèn một bước ngay sau mình, trong cùng cấp. Mình duyệt xong thì tới lượt người đó                                                                                                                                                                                                                                                      |
| Thêm người "cùng tôi"  | người được thêm vào nhóm của mình, quyết theo cách quyết của nhóm                                                                                                                                                                                                                                                                       |
| Chuyển                 | việc chuyển hẳn sang người khác; việc của mình thành "Đã chuyển", ghi rõ ai chuyển cho ai và lý do                                                                                                                                                                                                                                      |
| Cho ý kiến             | ghi ý kiến mà không quyết; hiện trong mục Hoạt động                                                                                                                                                                                                                                                                                     |

Người được thêm hay được chuyển tới cũng phải qua luật không tự duyệt.

## Sửa chứng từ đã duyệt

Không có "Tạo bản sửa đổi". Muốn sửa một chứng từ đã duyệt thì làm theo ba bước:

1. **Huỷ** chứng từ đã duyệt. Bắt ghi lý do. Huỷ là thao tác riêng, tích trong trang Vai trò, và theo luật Huỷ ở
   [process.md](process.md#huỷ-đóng-xoá).
2. **Nhân bản** chứng từ đã huỷ. Bản mới là một chứng từ **mới hoàn toàn**, không liên quan gì tới bản cũ: trạng thái
   Nháp, số mới, chỉ chép phần nội dung để người dùng sửa tiếp. Không chép lịch sử duyệt, bình luận và tệp của bình luận,
   trạng thái, Số tham chiếu và liên kết tới chứng từ nguồn. Đơn vị và Người phụ trách lấy theo người nhân bản. Không
   có liên kết qua lại giữa hai bản.
3. **Sửa rồi gửi duyệt lại.** Bản mới đi lại luồng từ đầu, theo luồng đang áp dụng lúc gửi.

Chứng từ Đã huỷ chỉ đọc, không quay lại trạng thái khác. Nếu chứng từ đã được dùng ở bước sau, ví dụ đã lập chứng từ B từ
nó, thì phải huỷ các chứng từ phía dưới trước (luật chung ở [process.md](process.md#huỷ-đóng-xoá)).

## Ví dụ: chứng từ loại A 80 triệu của phòng Kỹ thuật

```text
Cấp 1  Trưởng bậc 1                Một người    luôn áp dụng            từ chối → người gửi
Cấp 2  Kế toán: Lan, Minh           Một người    luôn áp dụng            từ chối → người gửi
Cấp 3  Hội đồng: GĐ, PGĐ KT, KTT    Đủ 2/3       số tiền > 50 triệu      từ chối → người từ chối chọn; gửi lại → tới thẳng cấp này
Cấp 4  Giám đốc                     Một người    số tiền > 500 triệu
```

1. An gửi chứng từ. Bình, trưởng phòng Kỹ thuật, nhận việc và duyệt.
2. Ở cấp 2, Lan đang nghỉ phép. Minh duyệt; nhóm "Một người" đã qua nên việc của Lan sang "Không cần quyết".
3. Ở cấp 3, Giám đốc duyệt. Phó giám đốc kỹ thuật thêm người "trước tôi" là Hùng, kỹ sư trưởng. Hùng không phải người
   duyệt của cấp nên chỉ cho ý kiến: Không đồng ý, "sai mã ở dòng 2". Phó giám đốc từ chối. Kế toán trưởng cũng từ
   chối, nhóm không còn đủ 2/3 nên cấp bị từ chối. Kế toán trưởng, người từ chối sau cùng, chọn trả về người gửi.
4. Chứng từ sang Bị trả lại. An sửa dòng 2 và gửi lại thành vòng 2. Cấp 3 được đặt "gửi lại → tới thẳng cấp này", nên
   cấp 1 và cấp 2 giữ kết quả, không phải duyệt lại.
5. Ở vòng 2, Giám đốc và Kế toán trưởng duyệt, đủ 2/3; việc của Phó giám đốc sang "Không cần quyết". Cấp 4 bị bỏ qua vì
   số tiền chưa tới 500 triệu. Chứng từ sang Đã duyệt.

## Giao diện

- **Trang chi tiết chứng từ** (khuôn [record-page.md](record-page.md)):
  - Header: nhãn trạng thái. Nút chính tuỳ người xem: "Gửi duyệt" (hoặc "Xác nhận") cho người gửi; với người đang có
    việc duyệt thì hai nút "Duyệt" và "Từ chối" đứng cạnh nhau. Menu "…" có "Cho ý kiến", "Thêm người duyệt" và
    "Chuyển" nếu cấp cho phép, "Rút lại" cho người gửi. Xem danh sách thao tác chung ở
    [record-page.md](record-page.md#header-ghim-trên-cùng).
  - Cột phải có thêm khối **Tiến trình duyệt**: các cấp từ trên xuống. Mỗi cấp ghi tên và các nhóm bên trong. Mỗi nhóm
    ghi cách quyết, trạng thái (đang chờ, đã qua, bị từ chối, bỏ qua), từng người kèm kết quả và thời gian. Cấp đang chờ được tô nổi, cấp bị bỏ qua thì mờ, có ghi lý do bỏ qua. Có chọn vòng nếu chứng từ đã
    gửi nhiều lần.
  - Mục Hoạt động: gửi, duyệt, từ chối kèm lý do, thêm người, chuyển, nhắc, tự xử lý khi quá hạn.
  - Trang tự cập nhật khi người khác vừa quyết, nhờ realtime sẵn có.
- **Việc duyệt nằm trong Hộp thư** sẵn có của app, không có trang riêng (2026-11-21):
  - mục **Việc duyệt** trong Hộp thư, ba cách xem "Chờ tôi duyệt", "Tôi đã xử lý", "Tôi đã gửi"; lọc theo loại chứng
    từ, quá hạn hay chưa;
  - bấm một việc thì ngăn bên phải hiện tóm tắt chứng từ, khối Tiến trình duyệt, hai nút Duyệt và Từ chối (Từ chối bắt
    ghi lý do), và liên kết mở trang chứng từ đầy đủ;
  - biểu tượng Hộp thư trên thanh icon hiện số việc đang chờ: việc duyệt và việc được giao
    ([sidebar.md](sidebar.md), [assignment.md](assignment.md));
  - nút "Uỷ quyền" nằm ở mục này.
- **Thông báo**, gửi qua ba kênh (2026-11-21):

  | Khi                             | Hộp thư | Thông báo trình duyệt | Email |
  | ------------------------------- | ------- | --------------------- | ----- |
  | có việc duyệt mới               | có      | có                    | có    |
  | được thêm hoặc được chuyển việc | có      | có                    | có    |
  | sắp quá hạn                     | có      | có                    | có    |
  | chứng từ của mình bị trả lại    | có      | có                    | có    |
  | uỷ quyền cho mình bắt đầu       | có      | có                    | có    |
  | chứng từ của mình được duyệt    | có      |                       |       |
  - Nội dung chỉ gồm loại chứng từ, số, người gửi và việc cần làm. Không đưa thông tin của nhóm thông tin nhạy cảm vào
    thông báo, vì thông báo lưu lại và không tự ẩn theo quyền.
  - Bấm vào thông báo thì mở việc đó trong Hộp thư (`/inbox?approvalTask=<việc>`), nơi có đủ chứng từ và nút quyết
    định; thông báo cho người gửi mở lần gửi của họ (`/inbox?kind=approval&approvalItem=run:…`). Khác thiết kế: bản đầu
    ghi "mở thẳng chứng từ", nhưng app chưa có trang chứng từ cho loại nào và việc duyệt nằm ở Hộp thư. Email chỉ để báo;
    duyệt vẫn làm trong app.
  - Thông báo trình duyệt cần HTTPS. Trên iPhone, người dùng phải thêm app vào Màn hình chính rồi mở từ đó; app phải có
    file manifest. Xem [platform.md](platform.md).
  - Email gửi từ một hộp thư hệ thống qua SMTP, cấu hình một lần ở server.
  - Gửi sau khi bước duyệt đã lưu xong, mỗi việc một mã chống gửi trùng.

- **Cài đặt hệ thống → Quy trình, tab Luồng duyệt** (gộp vào mục Quy trình, xem
  [process.md](process.md#giao-diện)):
  - danh sách loại chứng từ và luồng của từng loại;
  - trang cấu hình luồng: các cấp xếp dọc, đổi thứ tự bằng nút Lên/Xuống (không kéo thả), mỗi cấp mở ra các mục ở phần
    "Cấu hình một cấp duyệt";
  - sơ đồ luồng theo thư viện sơ đồ sẵn có của app;
  - lịch sử phiên bản;
  - các lần duyệt đang chạy hoặc đã xong xem ở tab Lịch sử chạy của mục Quy trình.

### Giao diện: chi tiết (2026-11-21)

Mẫu tham khảo và kế hoạch ở `storage/ui-workflow/approval-ui/design.md`. Tông của mục Quy trình là lime.

- **Trạng thái của việc duyệt** là nhãn pill có chữ, mỗi trạng thái một màu: Đang chờ (vàng), Đã duyệt và Đồng ý
  (xanh lá), Từ chối và Không đồng ý (đỏ), Đã chuyển (xanh dương), Chờ tới lượt và Không cần quyết, Đã huỷ (xám). Lần
  gửi dùng màu trạng thái chứng từ: Đang duyệt, Đã duyệt, Bị trả lại, Đã huỷ, Rút lại về Nháp.
- **Khối Tiến trình duyệt** (`client/components/approval/`) là một cột dọc các cấp. Mỗi cấp một thẻ viền đủ bốn
  cạnh: số thứ tự trong ô vuông bo góc, tên cấp, nhãn trạng thái; cấp đang chờ có viền màu `--ring` và nền nhạt, cấp
  bỏ qua mờ đi và ghi lý do. Trong thẻ là các nhóm: tên nhóm, cách quyết bằng chữ ("Một người", "Tất cả", "Lần lượt",
  "Đủ 2/3"), rồi từng người một dòng: avatar, tên, kết quả, thời gian tương đối, ý kiến nếu có, ghi chú "uỷ quyền từ",
  "do … thêm", "tự động, đã duyệt ở cấp trước". Có chọn lần gửi khi chứng từ gửi nhiều lần. Trên dòng đầu là tên luồng,
  người gửi và lúc gửi.
- **Thanh quyết định** của người duyệt: ô ý kiến ngay trên, rồi "Duyệt" (nút chính), "Từ chối" (nút viền chữ đỏ),
  "Thêm" (menu: hỏi ý kiến, thêm người sau tôi, thêm người cùng tôi, chuyển việc; chỉ hiện mục cấp cho phép). Từ chối
  mở hộp thoại bắt ghi lý do; cấp cho chọn nơi trả về thì hộp thoại có ô chọn (người gửi hoặc một cấp đã qua). Trên
  điện thoại và máy tính bảng thanh này dính đáy màn hình, nút cao 44px, Duyệt rộng nhất ở bên phải cho ngón cái. Việc
  hỏi ý kiến chỉ có "Đồng ý" và "Không đồng ý". Người khác đã quyết trước (409) thì báo "Việc này đã có người quyết" và
  tải lại.
- **Hộp thư.** Việc đang chờ tôi đứng đầu danh sách và được tính vào số chờ. Mục "Duyệt" trong bộ lọc loại có ba cách
  xem: Chờ tôi duyệt, Tôi đã xử lý, Tôi đã gửi, lọc theo loại chứng từ và quá hạn, và nút "Uỷ quyền" (danh sách uỷ quyền
  của tôi, đặt mới, huỷ). Bấm một việc thì ngăn phải hiện: loại và số chứng từ, người gửi, hạn, tóm tắt các trường của
  chứng từ, khối Tiến trình duyệt và thanh quyết định. Bấm một lần gửi của tôi thì hiện khối Tiến trình duyệt của lần đó.
- **Gửi duyệt và Rút lại** là một thành phần cho trang chứng từ: nút chính "Gửi duyệt" hoặc "Xác nhận" (khi luồng
  không có cấp), "Rút lại" khi chưa ai quyết; lỗi không tìm được người duyệt nói rõ cấp nào.
- **Cài đặt hệ thống › Quy trình** có bốn tab: Quy trình, Luồng duyệt, Uỷ quyền, Lịch sử chạy. Uỷ quyền tách thành tab
  riêng vì nó có quyền riêng: người chỉ có quyền đặt uỷ quyền hộ thì chỉ thấy tab đó.
  - Tab Quy trình: mỗi loại chứng từ một dòng (ô icon theo tông loại, tên, phân hệ, số phiên bản, số luồng duyệt, số
    tham số). Mở một loại: sơ đồ các bước, bấm bước có tham số thì mở ô chỉnh tham số đúng bước đó; bảng tham số; các
    luồng duyệt của loại; việc kéo theo; phiên bản tham số.
  - Tab Luồng duyệt: chọn loại chứng từ, rồi danh sách luồng theo thứ tự xét, luồng mặc định luôn cuối; đổi thứ tự bằng
    nút Lên, Xuống trong menu của dòng (không chỉ kéo thả). Mỗi dòng: tên, điều kiện viết thành câu, số cấp, phiên bản,
    đang dùng hay ngừng.
  - Trình soạn luồng: tên, điều kiện áp dụng, rồi các cấp xếp dọc như khối Tiến trình duyệt. Mỗi cấp mở ra các mục của
    "Cấu hình một cấp duyệt": điều kiện vào cấp, nhóm (nguồn người duyệt, cách quyết, số cần đủ), khi từ chối, sau khi gửi
    lại, cho thêm và chuyển, nhắc và hạn, khi không có ai. Thêm cấp bằng nút giữa hai cấp và cuối danh sách; đổi thứ tự
    bằng nút Lên, Xuống. Lưu là một phiên bản mới; ai khác lưu trước (409) thì báo và cho tải lại. Lịch sử phiên bản xem
    được, mở một phiên bản cũ ở chế độ chỉ đọc. Bên phải (dưới, trên điện thoại) là bản xem trước các cấp nói bằng lời.
  - Tab Uỷ quyền: danh sách uỷ quyền (người uỷ quyền, người nhận, thời gian, loại chứng từ, trạng thái), đặt hộ và huỷ.
  - Tab Lịch sử chạy: chọn loại chứng từ, lọc đang duyệt, việc kéo theo lỗi, tìm theo số; mở một chứng từ thì thấy sơ đồ tô
    các bước đã đi, từng lần chuyển, việc kéo theo và tiến trình duyệt.

## Quyền

- **Cấu hình luồng duyệt**: quyền quản trị "Quy trình: quản lý luồng duyệt", tích trong trang Vai trò. Có quyền này không có nghĩa
  là được duyệt chứng từ.
- **Quyết một việc duyệt**: chỉ người đang giữ việc đó. Server kiểm theo việc duyệt, không theo vai trò.
- **Xem chứng từ khi được giao duyệt**: người duyệt phải xem được chứng từ, kể cả khi nó nằm ngoài phạm vi dữ liệu thường
  ngày của họ. Người đang hoặc đã được giao duyệt tự động xem được chứng từ, không cần cài, và thấy **đủ mọi nhóm thông
  tin** trên chứng từ đó, kể cả nhóm vai trò của họ không được tích, để duyệt có đủ số liệu.
- **Gửi duyệt**: thao tác của từng loại chứng từ, tích trong trang Vai trò như các thao tác khác. Một ô tích gồm cả Rút
  lại.

## Dữ liệu (phác thảo)

- `approvalFlows`: loại chứng từ, tên, đang dùng hay không, phiên bản hiện hành.
- `approvalFlowVersions`: luồng đầy đủ dạng JSON (các cấp và cấu hình), người lưu, lúc lưu. Không sửa sau khi lưu.
- `approvalRuns`: loại và mã chứng từ, vòng, bản chụp luồng, cấp hiện tại, trạng thái, người gửi, lúc gửi, lúc kết thúc.
- `approvalTasks`: lần duyệt, cấp, các nhóm người đó thuộc, người được giao, thứ tự, kiểu (gốc, thêm trước, thêm sau, thêm cùng, chuyển tới), ai
  thêm hay chuyển, trạng thái, ý kiến, lúc quyết, hạn.
- `approvalDelegations`: người uỷ quyền, người nhận, từ lúc, đến lúc, loại chứng từ áp dụng, người đặt.
- Trên mỗi chứng từ: trường trạng thái, do bộ máy vòng đời quản lý, và liên kết tới lần duyệt hiện tại.
- Việc chuyển trạng thái chứng từ đi qua bộ máy vòng đời, nên việc chạy kèm có thử lại. Mỗi lần chuyển cũng ghi vào
  kho nhật ký chung ([audit.md](audit.md)).
- Hạn nhắc và hạn xử lý lưu trên từng việc duyệt (`remindAt`, `dueAt`). Một việc quét định kỳ của app tìm việc tới
  hạn để nhắc, đẩy lên, tự duyệt hoặc tự từ chối. Bộ máy vòng đời không hẹn giờ được theo từng cấp duyệt. Việc duyệt được tạo khi lần duyệt vào một cấp và đóng khi cấp đó kết thúc.

## Phụ thuộc

- **Module tổ chức** ([organization.md](organization.md)): các nguồn theo trưởng, phó và cấp trên, điều kiện "Đơn vị
  = …" và luật đẩy lên cấp trên khi quá hạn đều cần nó.
- **Trang Người dùng và Phân quyền** đã đăng ký (`client/routes.ts`), gán vai trò được ở đó.

## Ngoài phạm vi vòng đầu

- Hai nhánh duyệt chạy song song rồi gộp lại, ví dụ Kế toán và Pháp chế duyệt cùng lúc. Có thể làm gần đúng bằng một cấp
  "Tất cả" gồm người của cả hai bên.
- Duyệt qua email hay qua ứng dụng chat.
- Quản trị can thiệp vào lần duyệt đang chạy (duyệt thay, đổi cấp). Đặt uỷ quyền hộ không tính là can thiệp.

## Đã chốt

- Một cấp có thể chia nhiều nhóm chạy song song, mỗi nhóm có nguồn người duyệt và cách quyết riêng. Cấp qua khi mọi
  nhóm qua; một nhóm hỏng thì cả cấp bị từ chối.
- Bộ duyệt hai tầng; quản trị cấu hình luồng duyệt trên giao diện. Không dùng plugin duyệt thương mại.
- Một loại chứng từ có nhiều luồng, chọn theo điều kiện. Luồng đầu tiên thoả điều kiện được dùng, và luôn có một luồng
  mặc định.
- Có uỷ quyền duyệt theo khoảng thời gian, chỉ chuyển một bước.
- Không có "Tạo bản sửa đổi". Sửa chứng từ đã duyệt bằng cách huỷ, nhân bản, sửa rồi gửi duyệt lại. Bản nhân bản là
  chứng từ mới hoàn toàn, số mới, không liên kết với bản cũ (2026-11-21).
- Luồng được phép không có cấp nào; khi đó chứng từ sang Đã duyệt ngay và nút ghi "Xác nhận" (2026-11-20).
- Người được giao duyệt tự xem được chứng từ và thấy đủ mọi nhóm thông tin trên đó (2026-11-21).
- Việc duyệt nằm trong Hộp thư; thông báo qua Hộp thư, thông báo trình duyệt và email (2026-11-21).
- Thời hạn duyệt tính theo giờ đồng hồ; giờ làm việc để sau (2026-11-21).
- Chứng từ Bị trả lại sửa thẳng rồi gửi duyệt lại, không có bước "Sửa lại" về Nháp (2026-11-21).

## Để sau

- Loại chứng từ nào gắn bộ duyệt đầu tiên. Chủ dự án để sau (2026-11-20). Khi làm bộ duyệt trước, mình thử nó bằng một
  loại chứng từ mẫu chỉ có trong test, không hiện trong app.
