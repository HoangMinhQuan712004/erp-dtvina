# Quy trình duyệt vẽ lại: luồng dạng sơ đồ nhánh (thiết kế, 2026-12-13)

Chủ dự án (13/12): "ui/ux chỗ này khó dùng quá … sao mọi thứ nó cứ to đùng thế", "cấu hình luồng duyệt thì bạn nên áp dụng DAG … có cái menu để thêm cấu hình điều kiện, rẽ nhánh", "vẽ lại thiết kế của quy trình duyệt … cho thông minh hơn, logic hơn và dễ dùng hơn", rồi "thiết kế lại đi, đừng bị bias vào cái cũ".

**Bản 2 (13/12, sau khi chủ dự án xem bản 1):** "bỏ liệt kê có bao nhiêu phiếu trong thiết kế đi, ở đây là chỗ để cấu hình … chưa dễ dùng lắm … cái tôi ưu tiên là sự gọn gàng … tích hợp được AI để hỏi đáp và tạo luồng duyệt được thì tuyệt vời". Bản 2 bỏ mọi số phiếu khỏi chỗ cấu hình, gộp hai loại nút chọn đường thành "Điều kiện", đưa "Kết thúc sớm" vào nhánh, bỏ cột phải thường trực, và thêm AI qua plugin Agents (mục 5b). Phần mô hình, bộ chạy, migration của bản 1 giữ, chỉ sửa chỗ gộp nút.

**Bản 2.1 (13/12, chủ dự án xem bản 2):** "như này có vẻ hơi thiếu đó nhá, duyệt, từ chối đâu", rồi "kiểu khi ở chỗ nào từ chối thì sẽ trả về đâu ấy". Mỗi thẻ bước có thêm dòng "Từ chối → …", luôn hiện, bấm vào là chọn đích ngay tại thẻ. Cuối sơ đồ có hai điểm kết thúc "Đã duyệt → Ghi sổ" và "Bị từ chối". Thêm đích "một bước ở trên" và "Thử với chứng từ" có thêm "giả sử bước X từ chối" (5.4b, 5.6). Mô hình chỉ thêm một đích (3.1, R15).

Tài liệu này CHỈ là thiết kế, chưa được duyệt để dựng. Giao nộp kèm ở `storage/ui-workflow/vong-3/luong-duyet-ux/`:

- `viec-nguoi-dung.md`: các việc, đếm bằng cú bấm, bản 1 và bản 2. Thiết kế đi từ đây.
- `giu-lai.md`: soát cuối, mọi khả năng cũ nằm ở đâu trong bản mới, và những gì bản 2 bỏ.
- `tham-khao.md`: 6 nguồn web và tài liệu plugin Agents.
- `mock-v2/*.html` và `mock-v2/png/*-{1440,1024,768,390}.png`: 29 màn và trạng thái của bản 2 và 2.1 (mục 5.9). `mock/` giữ bản 1 để so.

Bản vẽ được vẽ từ việc người dùng và tham khảo; không mở lại màn cũ, không đọc mã giao diện cũ. Mô hình cũ (`server/approval/flow.ts`, `state.ts`, `service.ts`) chỉ được đọc để biết những khả năng phải còn.

## 1. Ba chữ của chủ dự án, nói bằng quyết định

- **Logic.** Một loại chứng từ có MỘT luồng duyệt. Luồng là một sơ đồ: Bắt đầu, các nút, Kết thúc. Mọi lựa chọn đường đi nằm trong sơ đồ, không còn "nhiều luồng, luồng đầu tiên khớp thì chạy" song song với "điều kiện bỏ qua của từng cấp" và "nhóm trong cấp". Thứ bậc: loại chứng từ › luồng › nút. Một khái niệm một tên (mục 2).
- **Thông minh.** Máy chọn bớt và nói được: luồng mới bắt đầu từ một câu tả bằng lời; hỏi "hoá đơn 30 triệu ai duyệt?" thì AI trả lời và tô đường trên sơ đồ; lỗi được máy tìm ngay khi sửa. Chỗ cấu hình không có số phiếu; số vận hành chỉ ở Lượt chạy, mỗi trang ở đó nhiều nhất một gợi ý.
- **Dễ dùng và gọn (ưu tiên số một của chủ dự án).** Một loại hộp cho mọi nút; nhãn nhánh là chữ trên cạnh; "+" chỉ hiện khi cần; bảng cấu hình chỉ mở khi chọn một nút và vừa 1440×900 không cuộn. Sửa thẳng, không có nút "Sửa". Chữ 12/13/14, tiêu đề 20, nút và ô 32px (44px khi chạm), khoảng cách 4/8/12/16/24.

## 2. Tên gọi (dùng giống nhau ở mọi màn, mọi API, mọi thông báo)

| Tên                  | Nghĩa                                                                                                                                                                                                                  | Không gọi là                      |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Luồng duyệt          | Sơ đồ duyệt của một loại chứng từ. Mỗi loại một luồng.                                                                                                                                                                 | làn, trường hợp, luồng mặc định   |
| Nút                  | Một ô trên sơ đồ. Có 3 loại người dùng thêm được: Bước duyệt, Điều kiện, Song song. Bắt đầu, Kết thúc là chữ, không phải ô.                                                                                            | cấp, node                         |
| Bước duyệt           | Nút có người duyệt.                                                                                                                                                                                                    | cấp duyệt, level                  |
| Điều kiện            | Nút chọn một nhánh cho chứng từ. Hai cách đặt: **Theo khoảng tiền** (một trường số hoặc ngày, các **mốc**) hoặc **Tự đặt điều kiện** (mỗi nhánh một câu, xét trái sang phải, cuối là Còn lại).                         | chia theo trường, rẽ nhánh, thang |
| Song song            | Nút mở nhiều nhánh duyệt cùng lúc; xong hết mới đi tiếp.                                                                                                                                                               | nhóm trong cấp                    |
| Đi hết nhánh thì     | Lựa chọn của một nhánh Điều kiện: "Đi tiếp xuống dưới" (mặc định), "Duyệt xong luôn", "Không cho gửi" (chỉ nhánh chưa có bước).                                                                                        | kết thúc sớm                      |
| Nhánh                | Một đường ra của Điều kiện hoặc Song song. Nhánh cuối của Điều kiện tự đặt là **Còn lại**.                                                                                                                             | làn                               |
| Chỗ gộp              | Nơi các nhánh của một nút gặp lại. Chỉ có trong dữ liệu; trên sơ đồ là chỗ các đường nhập lại, không có chấm, không bấm được.                                                                                          |                                   |
| Từ chối →            | Dòng thứ ba của thẻ bước: bị từ chối ở bước này thì chứng từ về đâu ("Người lập, gửi lại: từ đầu", "Bước ngay trước", tên một bước ở trên, "Người từ chối chọn", "Kết thúc").                                          | khi từ chối thì, returnTo         |
| Đã duyệt, Bị từ chối | Hai điểm kết thúc ở đáy sơ đồ. "Đã duyệt → Ghi sổ" (loại kế toán) hoặc "Đã duyệt"; "Bị từ chối" kèm "Chứng từ huỷ" là nơi tới của bước đặt "Kết thúc". Trả về người lập thì đường về chữ "Người lập gửi duyệt" ở đỉnh. |                                   |
| Lượt chạy            | Một lần một chứng từ đi qua quy trình: gửi duyệt, các bước, kết quả, việc làm tiếp.                                                                                                                                    | run, lịch sử chạy                 |
| Bước đang chờ        | Bước duyệt của một lượt chạy đang chờ người quyết. Song song thì có thể nhiều bước đang chờ cùng lúc.                                                                                                                  | cấp hiện tại                      |
| Kẹt                  | Lượt chạy có bước đang chờ quá hạn mà bước không đặt việc khi quá hạn, hoặc bước đang chờ không còn ai nhận được việc (mục 6.6).                                                                                       |                                   |
| Uỷ quyền             | Giao tạm việc duyệt của một người cho người khác trong một khoảng thời gian.                                                                                                                                           |                                   |
| Thay hẳn một người   | Đổi một người duyệt thành người khác ở mọi luồng và chuyển việc đang chờ của họ.                                                                                                                                       |                                   |

## 3. Mô hình dữ liệu

### 3.1 Luồng là sơ đồ có cấu trúc

Luồng được lưu thành danh sách nút; cạnh suy ra từ `next` và `branches[].next`. Mỗi nút mở nhánh (Điều kiện, Song song) có đúng một Chỗ gộp (`join`). Vì thế sơ đồ luôn là sơ đồ nối tiếp–song song: không có vòng, nhánh nào cũng về Chỗ gộp của nó, rồi về Kết thúc. Trình sửa chỉ tạo ra được sơ đồ đúng hình này (thêm nút luôn qua "+" trên một cạnh), server vẫn kiểm lại đủ (mục 4) vì API nhận JSON.

```ts
/** approvalFlowVersions.definition khi schema = 2. Phiên bản cũ (schema 1: { conditions, levels }) vẫn đọc được. */
interface FlowGraph {
  readonly schema: 2;
  readonly nodes: readonly FlowNode[]; // thứ tự không có nghĩa; id duy nhất trong luồng
}

type FlowNode =
  StartNode | EndNode | StepNode | ConditionNode | ParallelNode | JoinNode;

interface StartNode {
  id: 'start';
  kind: 'start';
  next: string;
}
interface EndNode {
  id: 'end';
  kind: 'end';
} // "Duyệt xong": chứng từ sang Đã duyệt (hoặc Ghi sổ với loại kế toán)

/** Bước duyệt: một nhóm người, một cách quyết. Nhiều nhóm cùng lúc thì dùng Song song. */
interface StepNode {
  id: string;
  kind: 'step';
  next: string;
  title: string; // 1–200 ký tự; máy đề xuất từ "ai duyệt", người sửa được
  who: readonly ApproverSource[]; // 1–10 nguồn, giữ nguyên 8 kiểu nguồn và alsoRole đang có
  decide: 'one' | 'all' | 'sequential' | 'quorum';
  quorum?: number; // chỉ khi 'quorum', 1–50
  whenEmpty: 'skip' | 'error'; // không tìm được ai: bỏ qua bước, hoặc không cho gửi
  remindAfterHours: number | null;
  dueAfterHours: number | null;
  onOverdue: 'none' | 'escalate' | 'approve' | 'reject';
  /**
   * Bị từ chối ở bước này thì về đâu (bản 2.1 thêm 'step'). Mỗi bước tự mang giá trị của nó, không có mặc định
   * cấp luồng: bước mới chép returnTo/resubmit của bước ngay trên nó trên cạnh vừa thêm ('step' chép thành 'previous'),
   * bước đầu tiên là 'submitter' + 'restart'.
   */
  returnTo: 'submitter' | 'previous' | 'step' | 'choose' | 'end';
  returnStep?: string; // chỉ khi 'step': id một bước nằm trước trên MỌI đường tới bước này (R15)
  resubmit: 'restart' | 'resume'; // chỉ có nghĩa khi chứng từ về người lập ('submitter', hoặc 'choose'/'previous'/'step' rơi về người lập)
  allowAdd: boolean;
  allowTransfer: boolean;
}

interface Branch {
  key: string; // ổn định qua các phiên bản
  label?: string; // tên người đặt; trống thì máy viết từ điều kiện ("Từ 20 triệu")
  active: boolean; // nhánh tạm tắt: không xét, chứng từ đi tiếp nhánh sau
  next: string; // nút đầu của nhánh, hoặc id Chỗ gộp khi nhánh trống
  /** Đi hết nhánh thì (chỉ nhánh của Điều kiện). 'refuse' chỉ khi nhánh không có bước (R9). Mặc định 'continue'. */
  end?: 'continue' | 'approve' | 'refuse';
  refuseMessage?: string; // lời nhắn người lập đọc khi 'refuse'
}

/**
 * Điều kiện: một loại nút cho mọi lựa chọn đường (bản 2 gộp "Chia theo trường" và "Rẽ nhánh").
 * - ranges ("Theo khoảng tiền"/"Theo khoảng ngày"): một trường số hoặc ngày, 1–9 mốc tăng dần ngặt;
 *   nhánh = bounds.length + 1, trái sang phải từ khoảng thấp; `empty` là nhánh nhận chứng từ để trống trường.
 * - rules ("Tự đặt điều kiện"): mỗi nhánh có `when` (VÀ), xét trái sang phải, nhánh đầu tiên khớp thì đi;
 *   nhánh cuối là Còn lại, không có `when`, không xoá được. Lựa chọn, có/không, đơn vị, người đều đặt ở đây.
 * Đổi cách đặt giữa hai kiểu: ranges sang rules chép mốc thành câu điều kiện ("Tổng thanh toán từ 1.000.000
 * và nhỏ hơn 20.000.000"), giữ nguyên các nhánh và bước; rules sang ranges chỉ cho phép khi mọi câu là khoảng của một trường.
 */
interface ConditionNode {
  id: string;
  kind: 'condition';
  join: string;
  rule:
    | {
        kind: 'ranges';
        field: string;
        bounds: readonly (number | string)[];
        empty: string;
      }
    | { kind: 'rules' };
  branches: readonly (Branch & { when?: readonly FlowCondition[] })[]; // 2–10 nhánh
}

/** Song song: mọi nhánh chạy cùng lúc; Chỗ gộp đi tiếp khi mọi nhánh xong; một nhánh từ chối là cả lượt bị từ chối. */
interface ParallelNode {
  id: string;
  kind: 'parallel';
  join: string;
  branches: readonly Branch[]; // 2–5 nhánh
  whenAllEmpty: 'skip' | 'error'; // mọi nhánh đều không tìm được ai
}

interface JoinNode {
  id: string;
  kind: 'join';
  of: string;
  next: string;
}
```

`FlowCondition`, `ApproverSource` và 10 phép so sánh giữ nguyên như `server/approval/flow.ts`. Điều kiện đọc chứng từ lúc gửi (nội dung bị khoá trong lúc duyệt), nên mọi lựa chọn đường đi quyết định được ngay khi gửi (mục 6.1).

### 3.2 Giới hạn

| Giới hạn                           | Số                             | Lý do                                                              |
| ---------------------------------- | ------------------------------ | ------------------------------------------------------------------ |
| Nút trong một luồng, kể cả Chỗ gộp | 80                             | Vẽ và kiểm dưới 100 ms (mục 10); 40 bước là mục tiêu đo.           |
| Bước duyệt trong một luồng         | 40                             |                                                                    |
| Bước duyệt trên một đường đi       | 20                             | Bằng giới hạn cấp của mô hình cũ, Hộp thư và tiến độ đã chịu được. |
| Nhánh của một Điều kiện            | 10 (9 có điều kiện và Còn lại) | Giống Zapier; quá 10 thì dùng trường khác.                         |
| Nhánh của một Song song            | 5                              |                                                                    |
| Độ sâu lồng nút mở nhánh           | 3                              | Sâu hơn thì không đọc nổi trên điện thoại.                         |
| Điều kiện trong một nhánh          | 10                             | Như cũ.                                                            |
| Mốc                                | 9                              |                                                                    |

### 3.3 Bảng dữ liệu

- `approvalFlows`: mỗi loại còn đúng một dòng đang dùng (`archivedAt` null), ràng buộc duy nhất `(type) where archivedAt is null`. Cột `active` của dòng giữ nghĩa "Cần duyệt" của loại. Cột `sort`, `isDefault` không còn được đọc bởi mã mới (giữ trong bảng cho lượt chạy cũ và cho `down`).
- `approvalFlowVersions.definition`: JSON, schema 1 hoặc 2. Mỗi lần lưu là một phiên bản mới, như cũ.
- `approvalRuns`: thêm `active` (text JSON, mảng chỉ số bước đang chờ, nullable). `level` giữ nghĩa "bước đang chờ nhỏ nhất" để các câu lọc và sắp cũ còn đúng. `state` thêm `route` (mục 6.1).
- `approvalTasks`: không đổi (`level` là chỉ số bước trong lượt chạy).

## 4. Luật hợp lệ

Một hàm thuần `checkFlow(graph, type, facts?)` dùng chung cho trình sửa (chạy mỗi lần sửa), server (`normalizeFlow` cho schema 2) và công cụ đề xuất của AI (5b). `facts` là dữ liệu chỉ server có, từ bản 2 chỉ còn ai giữ vai trò nào theo đơn vị (`roleHolders`); không còn số phiếu 30 ngày. Không luật nào nói bằng số phiếu. Mỗi kết quả có `node`, `branch?`, `code`, mức (**lỗi**: không lưu được; **lưu ý**: lưu được), câu ngắn trên nút, câu đủ khi bấm, và cách sửa.

| Mã                   | Mức   | Câu ngắn trên nút             | Câu đủ                                                                                                                                                                                                                                | Nút sửa                                                  |
| -------------------- | ----- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| R1 `cycle`           | lỗi   | —                             | Sơ đồ có vòng (chỉ gặp khi gửi JSON qua API)                                                                                                                                                                                          | —                                                        |
| R2 `unreachable`     | lỗi   | —                             | Có nút không đi tới được từ Bắt đầu (API)                                                                                                                                                                                             | —                                                        |
| R3 `deadEnd`         | lỗi   | Nhánh không về Kết thúc       | Nhánh "X" dừng ở nút Y, không tới Chỗ gộp hay Kết thúc nào (API, hoặc dữ liệu hỏng)                                                                                                                                                   | Nối về Chỗ gộp                                           |
| R4 `badNesting`      | lỗi   | —                             | Nhánh của một nút gộp ở Chỗ gộp của nút khác (API)                                                                                                                                                                                    | —                                                        |
| R5 `noOtherwise`     | lỗi   | Thiếu nhánh Còn lại           | Chứng từ không khớp nhánh nào sẽ không biết đi đâu                                                                                                                                                                                    | Thêm nhánh Còn lại                                       |
| R6 `neverTaken`      | lỗi   | Nhánh không bao giờ tới       | Mọi chứng từ khớp nhánh này đều đã khớp nhánh "Y" đứng trước (điều kiện trùng hoặc rộng hơn)                                                                                                                                          | Xoá nhánh, hoặc Đưa lên trước "Y"                        |
| R7 `boundsOrder`     | lỗi   | Mốc trùng                     | Mốc 20.000.000 trùng mốc trên. Mỗi mốc phải lớn hơn mốc đứng trước                                                                                                                                                                    | Xoá mốc này                                              |
| R8 `rangeField`      | lỗi   | Trường không chia khoảng được | "Theo khoảng tiền" chỉ dùng trường số hoặc ngày; trường "Nhà cung cấp" thì đặt bằng "Tự đặt điều kiện"                                                                                                                                | Đổi sang Tự đặt điều kiện                                |
| R9 `refuseWithSteps` | lỗi   | Không cho gửi đặt sai chỗ     | "Không cho gửi" chỉ đặt ở nhánh chưa có bước: có bước rồi thì người duyệt đã duyệt vô ích                                                                                                                                             | Đổi thành "Đi tiếp xuống dưới"                           |
| R10 `noApprover`     | lỗi   | Chưa chọn ai duyệt            | Bước "Kế toán trưởng" chưa có nguồn người duyệt nào                                                                                                                                                                                   | Chọn người duyệt                                         |
| R11 `deadline`       | lỗi   | Nhắc sau hạn                  | Nhắc phải trước hạn; quá hạn muốn làm gì thì phải có hạn                                                                                                                                                                              | Sửa thời hạn                                             |
| R12 `limit`          | lỗi   | Quá 20 bước trên một đường    | Đường "Từ 20 triệu" có 21 bước duyệt                                                                                                                                                                                                  | —                                                        |
| R13 `field`          | lỗi   | Trường không có               | Loại này không có trường "Dự án" (thường gặp khi chép từ loại khác)                                                                                                                                                                   | Chọn trường khác                                         |
| R14 `roleNobody`     | lỗi   | Không ai giữ vai trò          | Cả công ty không ai giữ vai trò Trưởng phòng Hành chính, mà bước đặt "Không cho gửi" khi không tìm được ai: mọi chứng từ đi nhánh này sẽ bị chặn                                                                                      | Chọn người giữ vai trò, hoặc Đổi thành "Bỏ qua bước này" |
| R15 `returnTarget`   | lỗi   | Trả về bước ở nhánh khác      | Kế toán trưởng trả về Giám đốc, mà Giám đốc chỉ có ở nhánh "Công tác nước ngoài". Chỉ trả về được bước nằm trước trên cùng đường: không sang nhánh khác của một Điều kiện, không sang nhánh song song bên cạnh, không về bước nằm sau | Về bước ngay trước                                       |
| W1 `roleEmpty`       | lưu ý | Không ai giữ vai trò          | Phòng Kế toán chưa ai giữ vai trò Kế toán trưởng. Bước này sẽ bị bỏ qua (hoặc chặn gửi, tuỳ cài đặt của bước) với chứng từ của phòng đó                                                                                               | Chọn người giữ vai trò (sang Vai trò)                    |
| W2 `selfApprove`     | lưu ý | Người lập có thể tự duyệt     | Nguồn người duyệt của bước này có thể là chính người lập (trưởng đơn vị tự lập chứng từ); khi đó hệ thống tự ghi đã duyệt                                                                                                             | Thêm bước sau                                            |
| W3 `twiceInRow`      | lưu ý | Một người hai bước liền       | Phạm Quốc Bảo duyệt cả bước 2 và bước 3                                                                                                                                                                                               | Gộp hai bước                                             |
| W4 `quorumHigh`      | lưu ý | Đủ số lớn hơn số người        | Cần 3 người đồng ý nhưng vai trò hôm nay có 2 người                                                                                                                                                                                   | Sửa số                                                   |
| W5 `emptyBranch`     | lưu ý | Không cần duyệt               | Nhánh "Dưới 1 triệu" không có bước nào: chứng từ đi nhánh này được duyệt ngay khi gửi                                                                                                                                                 | —                                                        |
| W7 `sameBranches`    | lưu ý | Hai nhánh giống nhau          | Nhánh "Từ 1 triệu" và "Từ 20 triệu" có cùng các bước: chia ở mốc này không đổi gì                                                                                                                                                     | Gộp hai nhánh                                            |

R15 nói chính xác: `returnStep` phải là bước mà MỌI đường từ Bắt đầu tới bước từ chối đều đi qua. Trên sơ đồ nối tiếp–song song, đó là bước đứng trước trong cùng dãy, hoặc bước đứng trước nút mở nhánh bao ngoài trong dãy chứa nút đó. Xoá hay chuyển bước đích thì mọi bước trỏ tới nó báo R15. Trình sửa chỉ cho chọn bước hợp lệ (5.4b); R15 gặp khi chuyển, xoá bước, hoặc khi gửi JSON qua API.

W6 (một người gánh nhiều) và W8 (hạn xa hơn thực tế) của bản 1 bỏ: chỉ nói được bằng số 30 ngày, mà chỗ cấu hình không còn số. Mã W6, W8 không dùng lại cho luật khác.

Các lỗi R1, R2, R4 không thể sinh ra từ trình sửa; chúng chỉ có ở server (trả 400 `FLOW_INVALID` với `details.node`). Lưu ý không bao giờ chặn lưu. Lỗi ở dữ liệu thử (chứng từ mẫu của người không có đơn vị…) không phải lỗi của luồng và không đếm.

## 4b. Chuyển luồng cũ sang sơ đồ (migration mới)

Migration mới `20261214xxxx_approval_flow_graph`, không sửa migration cũ. Tự chứa, không import mã đang sống.

**up**, với mỗi loại có ít nhất một dòng `approvalFlows`:

1. Chép mọi dòng `approvalFlows` của loại vào bảng giữ `approvalFlowsBeforeGraph` (id, type, title, isDefault, active, sort, versionId) cho `down`.
2. Đọc các luồng theo đúng thứ tự `prepareSubmit` đang dùng (trường hợp theo `sort`, luồng mặc định cuối), và phiên bản đang dùng của mỗi luồng.
3. Dựng sơ đồ:
   - Chỉ có luồng mặc định: `start → [các bước của nó] → end`.
   - Có trường hợp: `start → Điều kiện` kiểu `rules` với một nhánh cho mỗi trường hợp theo thứ tự (`when` = điều kiện của luồng, `label` = tên luồng, `active` = `active` của luồng), `otherwise` = các bước của luồng mặc định. Luồng mặc định tắt, hoặc không có luồng mặc định, thì Còn lại là nhánh trống (cũ: không luồng nào khớp thì duyệt ngay).
   - Mỗi cấp thành bước theo thứ tự cấp. Cấp có điều kiện bỏ qua: bọc bằng Điều kiện `rules` hai nhánh, nhánh 1 `when` = điều kiện cấp chứa bước, Còn lại trống. Cấp có từ hai nhóm: Song song, mỗi nhóm một nhánh một bước, các thuộc tính của cấp chép vào từng bước; `whenAllEmpty` = `whenEmpty` của cấp; `whenEmpty` của bước = `whenEmpty` của nhóm.
   - `id` bước = `key` của cấp (thêm hậu tố nhóm khi tách), để thống kê theo bước nối tiếp được.
4. Ghi sơ đồ thành phiên bản mới của MỘT dòng: dòng luồng mặc định nếu có, không thì dòng trường hợp đầu tiên. Dòng đó `isDefault = true`, `active = true` nếu có ít nhất một luồng cũ đang bật. Các dòng khác `archivedAt = now`. Không xoá dòng nào: lượt chạy cũ trỏ tới chúng.
5. Lượt chạy đang mở không đổi: chúng giữ ảnh chụp schema 1 và phiên bản cũ (mục 6.5).

**Bằng chứng không đổi kết quả** (test bắt buộc trong đợt 1): với mỗi loại có dữ liệu, chạy mọi chứng từ 90 ngày qua qua luồng cũ (`prepareSubmit` hiện tại) và qua sơ đồ mới; người duyệt từng bước, thứ tự, cách quyết và việc "duyệt ngay" phải trùng hết. Thêm các ca tay: trường hợp tắt, mặc định tắt, không có mặc định, cấp có điều kiện bỏ qua, cấp ba nhóm `quorum`, cấp toàn nhóm rỗng với `whenEmpty` hai kiểu.

**down**: xoá các phiên bản schema 2 do migration này tạo (đánh dấu bằng `createdBy = 'migration:approval_flow_graph'`), trả `versionId`, `isDefault`, `active`, `sort`, `archivedAt` của mọi dòng từ bảng giữ, xoá bảng giữ, bỏ cột `archivedAt` và `approvalRuns.active`. Sơ đồ người dùng lưu SAU migration bị mất khi `down`; ghi rõ trong mã.

## 5. Màn hình (bản 2)

### 5.1 Cấu trúc module

Cài đặt › Quy trình duyệt có ba tab, mỗi tab ứng một kiểu việc (`viec-nguoi-dung.md`). Tab không mang số.

| Tab             | Việc                                                           | Có số vận hành   |
| --------------- | -------------------------------------------------------------- | ---------------- |
| **Luồng duyệt** | Dựng và xem ai duyệt từng loại (việc 1, 2, 7–12, 14, 15)       | Không            |
| **Lượt chạy**   | Tìm một chứng từ, chứng từ kẹt, việc làm tiếp lỗi (việc 4, 13) | Có               |
| **Uỷ quyền**    | Người vắng, người nghỉ hẳn (việc 3, 6)                         | Có (việc chuyển) |

Một loại chứng từ mở thành **trang luồng** `/settings/process/flows/:type` (trang con, ẩn menu Cài đặt, có đường quay lại bảng). Trang có ba tab: **Luồng duyệt** (sơ đồ), **Trạng thái** (sơ đồ trạng thái có tham số, việc làm tiếp), **Nhật ký** (phiên bản và ai đổi gì). Một lượt chạy mở thành ngăn kéo trên Lượt chạy.

### 5.2 Trang luồng: bố cục

- **Đầu trang**, một hàng: ô biểu tượng loại, tên loại (20), công tắc "Cần duyệt", "Bản 7, dùng từ 02/12" (ẩn khi hàng chật). Bên phải ba thứ: **trạng thái kiểm** ("Không có lỗi" chữ mờ, hoặc "2 lỗi" chữ đỏ; bấm mở danh sách lỗi), nút **"Thử với chứng từ"**, nút **"Hỏi AI"** (chỉ khi được dùng AI, 5b). Không có gợi ý đầu trang, không ô số.
- **Sơ đồ chiếm hết bề ngang và bề cao còn lại.** Nền phẳng `--table-head`, không chấm lưới. Vẽ từ trên xuống: chữ "Người lập gửi duyệt" ở đỉnh. Ở đáy, cùng một hàng, là **hai điểm kết thúc**: "Đã duyệt → Ghi sổ" (cuối đường chính; loại không ghi sổ thì "Đã duyệt") và, lệch phải, "Bị từ chối" với dòng nhỏ "Chứng từ huỷ". Các chữ này không có khung.
- **Mỗi nút là MỘT thẻ 264px** (bản 2.1 nới từ 240 để dòng từ chối không cắt chữ): biểu tượng xám và tên (13/600); dòng hai (12) là người duyệt hôm nay ("Phạm Quốc Bảo", "Theo phòng của người lập"), hoặc với Điều kiện là cách đặt ("Theo khoảng tiền"), với Song song là "Xong cả hai nhánh mới đi tiếp". **Thẻ bước có dòng ba "Từ chối → …"** (5.4b), luôn hiện. Ba loại nút khác nhau chỉ ở biểu tượng; không ô biểu tượng màu, không ảnh người trên thẻ.
- **Nhãn nhánh là chữ 12 đè lên cạnh** ngay dưới chỗ rẽ ("Dưới 1 triệu", "Từ 20 triệu", "Còn lại"), không khung, không số. Nhánh Song song không có nhãn. Các nhánh nhập lại ở một đường ngang, không chấm Chỗ gộp.
- **"+"**: nút tròn 20px. Trên chuột chỉ hiện khi rê hoặc tiêu điểm vào cạnh; **luôn hiện ở cuối mỗi nhánh và cuối luồng** (chỗ hay thêm nhất). Trên máy chạm hiện ở mọi cạnh, nhỏ 16px, vùng chạm 44px.
- **Sửa chưa lưu**: nút mới hoặc đã sửa chỉ đổi viền sang `--primary` (nhãn nhánh đổi chữ sang màu chính); không chip "Mới". Nút đang chọn: viền màu chính và vòng 1px. Nút có lỗi: viền đỏ, dòng hai thành câu lỗi ngắn màu đỏ.
- **Bảng cấu hình chỉ mở khi chọn một nút** (hoặc bấm nhãn nhánh), 360px bên phải, đẩy sơ đồ hẹp lại; đóng bằng X hoặc Esc thì sơ đồ lấy lại bề ngang. Đầu bảng: loại nút (12 mờ), tên sửa thẳng, ⋯, X; dưới là hai tab. Bảng vừa 1440×900 không cuộn: cái hay dùng ở tab đầu, cái ít dùng ở tab hai với mặc định hợp lý (5.4). Không gập.
- **Thanh lưu** ở chân vùng sơ đồ, chỉ khi có sửa: "Đã sửa 3 chỗ. Chứng từ đã gửi vẫn đi luồng cũ." cùng "Bỏ thay đổi", "Lưu luồng". Còn lỗi: "Còn 2 lỗi." đỏ và Lưu mờ. Không câu tác động, không số phiếu.
- **Thu phóng** ba nút ở góc dưới trái sơ đồ.

Số loại hộp và màu trên trang luồng, bản 1 (`mock/05`, `06`, `10`, `12`) và bản 2 (`mock-v2/06`, `07`, `13`, `15`):

|                                     | Bản 1                                                                                                                                                                                                                                                                        | Bản 2                                                                                                                             |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Loại hộp                            | 16: viên Bắt đầu/Kết thúc, thẻ bước, thẻ nút mở nhánh, ô biểu tượng màu trong thẻ, hộp nhãn nhánh, chip "Mới", hộp Kết thúc sớm viền đứt, chấm Chỗ gộp, "+", cột phải Kiểm tra, khung danh sách lỗi, ô chọn chứng từ thử, gợi ý vàng, bong bóng lỗi, thanh lưu, bộ thu phóng | 6: thẻ nút, "+", bộ thu phóng, bảng cấu hình (khi chọn), thanh lưu (khi sửa), menu nổi (dùng chung cho menu "+" và danh sách lỗi) |
| Hộp luôn thấy khi mở trang chưa sửa | 10                                                                                                                                                                                                                                                                           | 3 (thẻ nút, "+" cuối nhánh, thu phóng)                                                                                            |
| Màu trên sơ đồ                      | 9: tím, xanh dương, xanh lơ, xanh mòng két (bốn màu loại nút), xanh lá (kết thúc), màu chính, hổ phách, đỏ, xám                                                                                                                                                              | 3: xám, màu chính (chọn, sửa, đường thử), đỏ (lỗi). Màu ô loại chứng từ ở đầu trang giữ theo quy ước app.                         |

### 5.3 Menu "+"

Bấm "+" mở menu nổi ngay đó, mỗi mục một dòng 32px (biểu tượng, tên), không dòng phụ:

| Mục          | Thêm vào sơ đồ                                                                                                                                                                                                                                                    |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bước duyệt   | Bước mới, mở bảng cấu hình với ô chọn vai trò đang mở (vai trò hay đi sau bước trước xếp đầu).                                                                                                                                                                    |
| Điều kiện    | Nút Điều kiện mở bảng cấu hình ở "Theo khoảng tiền" nếu loại có trường tiền (chọn trường xong mới vẽ nhánh), không thì "Tự đặt điều kiện" với hai nhánh: "Nhánh 1" (chưa có điều kiện, báo lỗi tại chỗ) và Còn lại. Các bước đang ở sau cạnh này nằm sau chỗ gộp. |
| Song song    | Hai nhánh trống.                                                                                                                                                                                                                                                  |
| Tả bằng lời… | Chỉ khi được dùng AI. Mở ô gõ ngay tại menu ("ở đây thêm giám đốc từ 50 triệu"); kết quả đặt lên sơ đồ như 5b, chưa lưu. Ngăn cách với ba mục trên bằng một đường kẻ.                                                                                             |

"Kết thúc sớm" không còn là mục: đặt bằng "Đi hết nhánh thì" của nhánh (5.4). Mục không dùng được ở cạnh đó thì mờ và có câu vì sao ("Đã lồng 3 tầng"). Trên điện thoại menu là bảng dưới đáy màn, dòng 48px.

Menu ⋯ của một nút (đầu bảng cấu hình, chuột phải, nhấn giữ): Chép, Dán sau, Chuyển lên, Chuyển xuống, Chuyển vào nhánh…, Xoá. Xoá nút mở nhánh hỏi giữ nhánh nào, mặc định Còn lại.

### 5.4 Bảng cấu hình

- **Bước duyệt.** Tab **Ai duyệt**: nguồn người duyệt (mỗi nguồn một dòng: kiểu nguồn, giá trị, X; "Và cũng giữ vai trò…" là mục trong menu của dòng), "Thêm nguồn", câu "Hôm nay: Phạm Quốc Bảo. Đang uỷ quyền cho Ngô Thị Mai đến 14/12." (chữ, không khung); **Cách quyết** (ô chọn: Một người là đủ, Tất cả, Lần lượt, Đủ số N); **Không tìm được ai** (Bỏ qua bước này, Không cho gửi). Tab **Từ chối và hạn** (bản 2.1 đổi tên và đưa từ chối lên đầu): **Khi từ chối** (Trả về, Gửi lại thì; cùng giá trị với dòng "Từ chối →" trên thẻ, một dòng nhỏ nói bước mới chép cách từ chối của bước trên nó), **Thời hạn** (Hạn, Nhắc trước hạn, Quá hạn thì; gõ hạn thì Quá hạn thì tự thành "Chuyển lên trưởng đơn vị của người duyệt"), **Người duyệt được** (Thêm người duyệt, Chuyển cho người khác). Không dòng "30 ngày qua bước này mất…".
- **Điều kiện.** Tab **Nhánh**: nút nhóm "Theo khoảng tiền | Tự đặt điều kiện" (chữ đầu đổi thành "Theo khoảng ngày" khi trường là ngày; loại không có trường số hay ngày thì chỉ có Tự đặt).
  - Theo khoảng tiền: Trường; danh sách "Mốc 1 [ô số] X", "Mốc 2 …"; "Thêm mốc"; một dòng nhỏ "Thêm mốc thì nhánh mới chép sẵn các bước của nhánh nó tách ra". Mốc trùng hay nhỏ hơn mốc trước: ô viền đỏ, câu ngay dưới và "Xoá mốc này". Không biểu đồ, không "Chia đều số phiếu", không số trên khoảng.
  - Tự đặt điều kiện: một dòng "Xét từ trái sang phải; chứng từ đi nhánh đầu tiên khớp". Mỗi nhánh một khối tách bằng đường kẻ (không khung): số thứ tự, tên, Lên, Xuống, ⋯ (Tạm tắt, Xoá); các câu điều kiện (trường một dòng, phép so sánh và giá trị dòng dưới); "Và". Còn lại cuối, không xoá. "Thêm nhánh".
  - Tab **Khác**: "Trường để trống thì đi nhánh" (chỉ kiểu khoảng); **Đi hết nhánh thì** cho từng nhánh: Đi tiếp xuống dưới (mặc định), Duyệt xong luôn, Không cho gửi (chỉ nhánh chưa có bước; ô lời nhắn hiện cạnh khi chọn). Trên sơ đồ, nhánh "Duyệt xong luôn" dừng ở chữ "Duyệt xong, không qua bước sau", nhánh "Không cho gửi" dừng ở chữ "Không cho gửi"; cả hai không nối về chỗ gộp.
- **Song song.** Không tab: danh sách nhánh (số bước), "Thêm nhánh", "Mọi nhánh không tìm được ai thì: Bỏ qua, Không cho gửi", một câu luật gộp.
- **Bấm nhãn nhánh** mở bảng Điều kiện của nút đó, cuộn tới nhánh ấy.

### 5.4b Từ chối trên sơ đồ (bản 2.1)

Chủ dự án: "ở chỗ nào từ chối thì sẽ trả về đâu". Nhìn sơ đồ là biết, không rê chuột, không mở bảng.

- **Dòng "Từ chối →" trên mọi thẻ bước**, chữ 12, chữ "Từ chối →" màu `--destructive`, phần đích chữ thường:
  - "Từ chối → Người lập, gửi lại: từ đầu" hoặc "…, gửi lại: tiếp" (tiếp từ bước đã từ chối);
  - "Từ chối → Bước ngay trước";
  - "Từ chối → Kế toán trưởng" (tên một bước ở trên);
  - "Từ chối → Người từ chối chọn";
  - "Từ chối → Kết thúc".
    Gửi lại chỉ ghi khi đích là người lập, vì các đích khác không đưa chứng từ về người lập.
- **Đường đầy đủ tới đích chỉ vẽ khi rê, chọn bước, hoặc đang mở menu từ chối**: đứt nét đỏ 1,5px, mũi tên ở đích, đi ở lề cột, không cắt qua thẻ (được cắt qua cạnh). Ba kiểu đường:
  - về người lập: lên chữ "Người lập gửi duyệt" ở đỉnh, chữ đó có viền đỏ mảnh;
  - về một bước: vòng ở lề trái vào cạnh trái thẻ đích;
  - Kết thúc: xuống khe dưới thẻ, ra lề phải, vòng dưới hàng kết thúc rồi vào "Bị từ chối", chữ đó có viền đỏ mảnh.
    Không lúc nào có nhiều hơn một đường đỏ, trừ đường lỗi R15.
- **Bấm dòng "Từ chối →"** mở menu ngay dưới dòng đó (bản vẽ 26), không chọn thẻ, không mở bảng:
  - "Khi Kế toán trưởng từ chối, trả về": Người lập, Bước ngay trước, Một bước ở trên…, Để người từ chối chọn, Kết thúc, chứng từ huỷ;
  - "Người lập gửi lại thì": Duyệt lại từ đầu, Tiếp từ bước này;
  - "Áp cách này cho mọi bước" (đổi cả luồng trong một cú, hoàn tác được).
    Mục không dùng được thì mờ và có câu vì sao: bước đầu tiên không có "Bước ngay trước" và "Một bước ở trên…".
- **"Một bước ở trên…"** (bản vẽ 27): một dải mảnh trên sơ đồ ghi "Chọn bước nhận lại chứng từ khi Giám đốc tài chính từ chối. Bước chọn được có viền đứt." cùng nút "Thôi". Bước hợp lệ (R15) viền đứt màu chính, còn lại mờ. Rê lên một bước thì vẽ thử đường, bấm là xong. Esc thì thôi.
- **Bước mới** chép cách từ chối của bước ngay trên nó (3.1). Không có cách từ chối cấp luồng.
- **Điện thoại**: dòng phụ thứ hai "Từ chối → …" dưới người duyệt ở mọi bước; chạm dòng mở bảng dưới đáy với cùng các mục. Cuối danh sách có hai dòng "Đã duyệt → Ghi sổ" và "Bị từ chối, chứng từ huỷ".
- **Lượt chạy** (ngăn một lượt, chỉ đọc): thẻ vẫn có dòng "Từ chối →" theo ảnh chụp lúc gửi; không menu.

### 5.5 Lỗi

Lỗi hiện ở ba chỗ, cùng một câu: viền đỏ và dòng hai đỏ trên thẻ (nhãn nhánh đỏ có biểu tượng); trạng thái "2 lỗi" trên đầu trang, bấm mở menu nổi liệt kê lỗi, mỗi dòng có câu đủ và một nút sửa ("Đưa lên trước", "Chọn người"), bấm dòng thì chọn nút đó; thanh lưu "Còn 2 lỗi.". Lưu ý (W) không làm đỏ, chỉ nằm trong danh sách ấy dưới các lỗi. Không bong bóng riêng trên sơ đồ.

### 5.6 Thử với chứng từ

Bấm "Thử với chứng từ" thì nút thành ô chọn chứng từ ngay trên đầu trang, đã chọn sẵn chứng từ mới nhất của loại; trong ô có "Nhập giá trị" (chỉ các trường sơ đồ đang dùng và người lập). Sơ đồ: đường chứng từ đi đậm màu chính, ngoài đường mờ 35%, dòng hai của nút Điều kiện là giá trị ("35.200.000"), nhãn nhánh khớp đậm màu chính, dòng hai mỗi bước trên đường là người sẽ duyệt hôm nay ("Ngô Thị Mai (uỷ quyền)"). X cạnh ô để thôi thử. AI dùng đúng cách tô này khi trả lời "ai duyệt" (5b).

**Giả sử từ chối** (bản 2.1, bản vẽ 29): khi đang thử, cạnh ô chứng từ có ô thứ hai "Giả sử: mọi bước duyệt". Mở ô này thì liệt kê các bước trên đường của chứng từ; chọn "Trưởng phòng Mua hàng" thì:

- đầu ô thành "Trưởng phòng Mua hàng từ chối";
- thẻ đó viền đỏ, dòng hai "Trần Minh Đức từ chối";
- đường từ chối thật vẽ đỏ tới đích. Đích là người lập thì chữ đỉnh thêm "Trả về Nguyễn Văn An, gửi lại: từ đầu";
- nhánh song song bên cạnh ghi "Thôi chờ, không cần quyết";
- mọi cạnh dưới bước từ chối và "Đã duyệt" mờ.

Tính ở trình duyệt bằng `routeOf` cộng luật 6.3, không gọi thêm server.

### 5.7 Điện thoại (390) và máy tính bảng (768)

- **390**: sơ đồ thành danh sách dọc. Mỗi nút một dòng 48px (biểu tượng, tên, dòng hai; bước có thêm dòng "Từ chối → …"); nhánh là dòng chữ nhỏ, con thụt 16px có vạch dọc; cuối mỗi nhánh và cuối luồng có dòng "Thêm". Ba nút đầu trang thành một hàng dưới tab ("Không có lỗi", "Thử", "Hỏi AI"). Bảng cấu hình mở toàn màn; danh sách lỗi và menu "+" là bảng dưới đáy; khung AI của plugin phủ toàn màn, thẻ đề xuất có "Xem sơ đồ".
- **768**: sơ đồ đủ bề ngang, kéo để xem; "+" hiện ở mọi cạnh (chạm). Bảng cấu hình và khung AI nổi đè bên phải có bóng.
- **1024**: như 1440, menu Cài đặt thu về thanh biểu tượng; khi khung AI mở, sơ đồ hẹp lại.

### 5.8 Các màn khác

- **Luồng duyệt (bảng loại)**: `DataTable` hai cột: Loại chứng từ (ô biểu tượng, tên), Ai duyệt (chuỗi bước "Trưởng đơn vị › Kế toán trưởng", hoặc "Theo Tổng thanh toán: 3 nhánh"; loại không cần duyệt ghi mờ "Không cần duyệt"). Dòng có lỗi ghi chữ đỏ ngắn dưới chuỗi. Lọc: Tất cả, Cần duyệt, Không cần duyệt, Có lỗi (không số). Không cột Đang chờ, không gợi ý đầu trang. Trống: khối dạy một câu, bảng vẫn hiện.
- **Lượt chạy** (giữ số vận hành): như bản 1: lọc Đang chờ 23, Kẹt 3, Lỗi việc làm tiếp 1, Đã xong, Tất cả; cột Chứng từ, Người lập, Đang ở, Chờ, Gửi lúc; một gợi ý khi có chứng từ kẹt chung lý do.
- **Một lượt chạy** (ngăn kéo): sơ đồ chỉ đọc vẽ bằng cùng thẻ hai dòng; dòng hai là trạng thái ("Đã duyệt: Lê Văn Tâm 12/12 10:15" xanh lá, "Đang chờ Đỗ Thu Hà, 20 giờ" vàng có viền vàng, "Kẹt 3 ngày: không ai giữ vai trò" đỏ). Nhánh không đi thu thành một nhãn mờ "2 nhánh khác: không khớp". Kẹt có câu lý do và nút xử lý, thêm "Hỏi AI".
- **Uỷ quyền**: như bản 1, tab không số. Gợi ý duy nhất mới: người bị khoá tài khoản mà còn nằm trong luồng ("Trần Minh Đức đã bị khoá tài khoản nhưng còn ở 3 bước duyệt và có 5 việc đang chờ. [Thay hẳn bằng người khác]"), mở ngăn Thay hẳn đã điền người nghỉ.
- **Ngăn Uỷ quyền mới**, **Ngăn Thay hẳn một người**: như bản 1.

### 5.9 Danh sách bản vẽ (bản 2, `mock-v2/`)

| File                                    | Màn và trạng thái                                                                                                                   |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 01-luong-duyet                          | Bảng loại, hai cột, không số                                                                                                        |
| 02-luong-duyet-co-loi                   | Lọc Có lỗi                                                                                                                          |
| 03-luong-duyet-trong                    | Chưa loại nào cần duyệt                                                                                                             |
| 04-trang-luong-trong                    | Loại chưa có luồng, có AI: ô Tả bằng lời là lối chính, mẫu ở dưới                                                                   |
| 05-trang-luong-trong-khong-ai           | Như 04 khi không có AI: mẫu là lối chính, không nút Hỏi AI                                                                          |
| 06-trang-luong                          | Hoá đơn mua hàng: Điều kiện 3 nhánh, một Song song; mọi bước có "Từ chối → …"; rê lên Kế toán trưởng nhánh giữa: đường về người lập |
| 07-menu-cong                            | Menu "+" bốn mục                                                                                                                    |
| 08-buoc-ai-duyet                        | Bảng Bước duyệt, tab Ai duyệt; chọn Kế toán trưởng nhánh Từ 20 triệu: đường về bước ngay trước                                      |
| 09-buoc-han-tu-choi                     | Bảng Bước duyệt, tab Từ chối và hạn, đã sửa hạn (viền màu chính, thanh lưu)                                                         |
| 10-dieu-kien-khoang-tien                | Bảng Điều kiện theo khoảng tiền, mốc trùng                                                                                          |
| 11-dieu-kien-tu-dat                     | Đề nghị tạm ứng: Điều kiện tự đặt (Số tiền, Lý do), nhánh "Dưới 500.000" duyệt xong luôn                                            |
| 12-dieu-kien-khac                       | Bảng Điều kiện, tab Khác: Đi hết nhánh thì                                                                                          |
| 13-loi                                  | "3 lỗi" đang mở: nhánh không bao giờ tới, không ai giữ vai trò, trả về bước ở nhánh khác (R15)                                      |
| 14-thu-chung-tu                         | Thử với HDM-2026-00418: đường được tô; ô "Giả sử: mọi bước duyệt"                                                                   |
| 15-chua-luu                             | Thêm mốc 50 triệu và Giám đốc: viền màu chính, thanh lưu                                                                            |
| 16-ai-hoi-dap                           | Khung AI: "Hoá đơn 30 triệu ai duyệt?" (thẻ đường đi, sơ đồ tô) và "Luồng này có lỗ hổng gì?"                                       |
| 17-ai-de-xuat                           | Phiếu chi: AI dựng luồng từ một câu, đã đặt lên sơ đồ, chưa lưu                                                                     |
| 18-ai-hoi-lai                           | AI chưa hiểu "số tiền lớn", "giám đốc" nên hỏi lại; sơ đồ không đổi                                                                 |
| 19-khong-co-ai                          | Không có AI hoặc không được chat: không nút Hỏi AI, menu "+" ba mục                                                                 |
| 20-luot-chay, 21-luot-chay-ket          | Lượt chạy (giữ số vận hành)                                                                                                         |
| 22-mot-luot-dang-cho, 23-mot-luot-ket   | Một lượt chạy, sơ đồ chỉ đọc vẽ bằng thẻ mới                                                                                        |
| 24-uy-quyen, 25-ngan-thay-han-mot-nguoi | Uỷ quyền với gợi ý người bị khoá; ngăn Thay hẳn đã điền                                                                             |
| 26-menu-tu-choi                         | Bản 2.1: bấm "Từ chối →" của Kế toán trưởng: menu đích và gửi lại tại chỗ, đường về người lập                                       |
| 27-chon-buoc-tra-ve                     | Bản 2.1: "Một bước ở trên…" của Giám đốc tài chính: bước chọn được viền đứt, rê lên Kế toán trưởng                                  |
| 28-re-buoc-ket-thuc                     | Bản 2.1: rê lên Giám đốc tài chính (Từ chối → Kết thúc): đường tới "Bị từ chối"                                                     |
| 29-thu-gia-su-tu-choi                   | Bản 2.1: thử HDM-2026-00418, giả sử Trưởng phòng Mua hàng từ chối: đường đỏ về người lập                                            |

Bản vẽ trống của Lượt chạy, Uỷ quyền và ngăn Uỷ quyền mới không đổi so với bản 1 (`mock/15`, `21`, `22`). Tab Trạng thái và Nhật ký của trang luồng: mục 5.10, bản vẽ `mock-v4/`.

### 5.10 Tab Trạng thái và Nhật ký (đợt 4, 14/12)

Bản vẽ ở `storage/ui-workflow/vong-3/luong-duyet-ux/mock-v4/` (`node build.mjs`, `node shots.mjs`), ảnh `png/<tên>-{1440,1024,768,390}.png`. `build.mjs` dùng lại `lib.mjs` của `mock-v2`; `graph.mjs` chép từ `mock-v2` và thêm dấu so hai bản.

#### Việc người dùng làm ở hai tab

| #   | Việc                                                              | Cú bấm | Đường đi                                                                                      |
| --- | ----------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------------------- |
| 21  | Biết chứng từ loại này đi qua những trạng thái nào, cái gì đẩy nó | 1      | Tab Trạng thái (1): sơ đồ bên trái, cột "Theo trạng thái" ghi "Đi tiếp:" của từng trạng thái. |
| 22  | Đổi một tham số (cho nhận vượt 5% thành 10%)                      | 3      | Tab Trạng thái (1), gõ vào ô của tham số (2), "Lưu tham số" (3). Không có nút "Sửa".          |
| 23  | Biết tới Đã duyệt thì máy tự làm gì                               | 1      | Tab Trạng thái (1): dòng "Tự làm: Ghi bút toán kết chuyển" dưới Đã duyệt.                     |
| 12  | Xem ai đổi luồng, đọc bản cũ (giữ từ bảng việc)                   | 2      | Tab Nhật ký (1): mỗi bản có tóm tắt bằng lời ngay trên dòng; bấm một bản (2) xem trên sơ đồ.  |
| 24  | So bản đang dùng với bản trước                                    | 2      | Tab Nhật ký (1), "So với Bản 6" (2). So với bản khác: thêm chọn bản (3, 4).                   |
| 25  | Biết ai tắt Cần duyệt, ai đổi tham số, lúc nào                    | 1–2    | Tab Nhật ký (1), dòng nằm cùng dòng thời gian với các bản; lọc Loại nếu dài (2).              |

#### Tab Trạng thái

**Dữ liệu là của loại chứng từ, không phải của luồng.** Trạng thái, bước đi giữa chúng và việc tự làm (`process.followUps`) khai báo trong mã của loại (`.agents/rules/process.md`); người dùng chỉ sửa được **tham số** (`process.parameters`: `percent`, `number`, `integer`, `days`, `boolean`, có `min`, `max`, gắn vào trạng thái hay bước bằng `bindings`). Tab không thêm khả năng nào mô hình chưa có (mục Cần điều phối quyết, Đ4-1).

**Bố cục 1440** (`mock-v4/30`): dưới tab là hai cột, không khung lồng.

- **Trái: sơ đồ trạng thái.** `LifecycleDiagram` như hôm nay (mục 11), chiều dọc, nền `--table-head`, thu phóng ở góc dưới trái. Trạng thái có tham số mang nút cấu hình sẵn của `LifecycleDiagram` (`configuration`), hiện số tham số ("2"). Khi tắt Cần duyệt, Chờ duyệt và Bị trả lại mờ, có cạnh "Xác nhận" từ Nháp thẳng tới Đã duyệt (`33`). Phần này chỉ đổi dữ liệu đưa vào (`stateKind`, `dim`), không đổi thành phần.
- **Phải: cột "Theo trạng thái"**, 480px (400px dưới 1280), viền trái mảnh, cuộn riêng. Đầu cột một dòng: "Tham số đang dùng lưu 05/12/2026 bởi Phạm Quốc Bảo. Lưu mới chỉ áp cho chứng từ tạo sau đó." Sau đó **mỗi trạng thái một khối** theo thứ tự trên sơ đồ, các khối nối nhau bằng đường kẻ (không thẻ, không gập):
  - Hàng đầu: chip trạng thái màu tươi có chấm (màu của `DocumentStatus`), bên phải tối đa một thứ: "Ai duyệt: xem Luồng duyệt" (Chờ duyệt, mở tab Luồng duyệt) hoặc "2 phần việc" (Đang thực hiện).
  - "Đi tiếp:" một dòng 12 mờ, tên bước đậm: "Duyệt, Trả lại về người lập, Từ chối thành Đã huỷ". Bước tự động ghi "(tự động)" và vì sao ("khi có Phiếu nhập kho hoặc Hoá đơn mua hàng đầu tiên"). Đây là bản chữ của sơ đồ, nên trên điện thoại nó thay sơ đồ.
  - Phần việc (khi loại có `execution.parts`): "Nhận hàng bằng Phiếu nhập kho, Lập hoá đơn bằng Hoá đơn mua hàng. Đủ cả hai thì Hoàn tất tự động."
  - **Tham số**: tên (13/500), mô tả một dòng (12 mờ, lấy từ `description` của khai báo), ô bên phải 112px canh phải số, đơn vị trong ô ("%", "ngày"); `boolean` là công tắc. Ô gõ thẳng, không nút "Sửa". Tham số gắn vào bước (`{ transition }`) nằm ở khối của trạng thái mà bước đó đi ra.
  - **Việc tự làm** (`followUps`, chỉ đọc): biểu tượng `Zap`, "Tự làm: **Ghi bút toán kết chuyển**", dòng hai "Chạy nền ngay sau khi duyệt. Lỗi thì tự thử lại 5 lần, rồi hiện ở Lượt chạy, lọc Lỗi việc làm tiếp." (`32`, dữ liệu thật của Phiếu kết chuyển cuối kỳ). Không số lỗi, không số lượt (luật bản 2).
  - Hai trạng thái cuối không có gì thêm gộp một khối "Đã đóng, Đã huỷ: Kết thúc, không đi tiếp."
- **Chọn hai chiều**: bấm một trạng thái trên sơ đồ (hoặc nút cấu hình của nó) thì khối của nó tô nền `--accent` và cuộn vào giữa cột, tiêu điểm vào ô tham số đầu; bấm khối thì nút trên sơ đồ có viền màu chính. Không mở ngăn kéo.
- **Đang sửa** (`31`): ô đã sửa viền `--primary` và dòng "Trước: 5%" dưới ô; trạng thái có ô đã sửa viền màu chính trên sơ đồ. Ô sai (ngoài `min`/`max`, không nguyên với `integer`/`days`) viền đỏ và câu "Số ngày nguyên, từ 0 đến 90." ngay dưới, kiểm khi gõ. **Thanh lưu** ở chân cột, như tab Luồng duyệt: "Đã sửa 3 tham số." cùng "Bỏ thay đổi", "Lưu tham số"; còn ô sai thì "Còn 1 ô sai." đỏ và Lưu mờ. Ctrl/Cmd+S lưu. Rời tab hay rời trang khi chưa lưu: hỏi như tab Luồng duyệt (chung một bộ chặn rời trang). Bản sửa của tab Trạng thái và tab Luồng duyệt độc lập: mỗi tab một thanh lưu, lưu cái này không đụng cái kia.
- **Người khác vừa lưu** (`37`): `PUT` trả 409 thì tải lại tham số đang dùng, đặt lại phần người này đã sửa lên trên, thanh lưu nói "Đỗ Thu Hà vừa lưu tham số lúc 10:12. Đã nạp bản của họ; phần bạn sửa (Cho nhận vượt 10%) vẫn giữ. Xem lại rồi lưu." Một ô cả hai cùng sửa: giữ giá trị của người đang sửa và ghi "Đỗ Thu Hà vừa đặt 8%" dưới ô.
- **Chỉ xem** (`34`): người không có `settings:process` `parameters` thấy giá trị là chữ đậm (luật 32 của `record-layout.md`: không ô xám), không thanh lưu, đầu cột ghi "Bạn xem được, không sửa được. Sửa tham số cần quyền Tham số của Quy trình duyệt."
- **Trống** (`33`, loại không tham số, không việc tự làm): cột vẫn liệt kê trạng thái và "Đi tiếp:", trên cùng một dòng có biểu tượng `Info`: "Phiếu nhập kho không có tham số hay việc tự làm. Các trạng thái dưới đây để tra; muốn đổi ai duyệt thì sang Luồng duyệt." Không nút giả.
- **Đang tải** (`35`): khung xương sơ đồ (sáu hộp) và sáu khối cột; giữ đúng chỗ để không nhảy. **Lỗi** (`36`): một khối lỗi giữa vùng tab, câu có mã lỗi và "Thử lại"; đầu trang và các tab khác vẫn dùng được.
- **Không số vận hành**: tab không hiện `statusCounts`, `stats` mà `GET /process/types/:type` đang trả (số chứng từ ở mỗi trạng thái là việc của Lượt chạy và danh sách chứng từ).

**768** (`31-768`): sơ đồ ở trên cao 440px (kéo, thu phóng), cột ở dưới cả bề ngang, trang cuộn một lượt, thanh lưu dính đáy màn. **390**: không sơ đồ; cột "Theo trạng thái" là màn chính (danh sách thay sơ đồ, "Đi tiếp:" nói thay các cạnh), ô 44px, thanh lưu dính đáy, hai nút chia đôi bề ngang. **1024**: như 1440, cột 400px.

#### Tab Nhật ký

Theo luật Nhật ký (`components.md`, "A record's change log is its own Nhật ký tab"): một tab riêng, toàn bộ lịch sử của loại này, lọc thời gian, loại thay đổi, người làm (`FoldingFilterBar`), tải theo con trỏ khi cuộn tới, không lặp tên loại.

**Bố cục 1440** (`40`): hai cột.

- **Trái, 400px (340px dưới 1280): dòng thời gian.** Thanh lọc trên cùng: ô thời gian ("90 ngày") và nút "Lọc" (gấp sẵn vì cột hẹp hơn 50rem, đúng `FoldingFilterBar`; số bộ lọc đang bật trên nút). Dòng nhóm theo ngày ("Hôm nay", "13/12/2026", dính đầu khi cuộn). Mỗi dòng: ô biểu tượng loại thay đổi, tên đậm và giờ bên phải, tối đa **ba** câu thay đổi, rồi ảnh và tên người làm (12 mờ). Ba loại dòng:
  - **Bản N** (lưu luồng): "Bản 7" và chip "Đang dùng" (xanh lá) ở bản đang dùng. Câu thay đổi so với bản liền trước, mỗi câu có dấu `+` xanh lá, `−` đỏ, bút chì hổ phách: "Thêm Song song sau Kế toán trưởng ở nhánh Từ 20 triệu: Giám đốc tài chính và Trưởng phòng Mua hàng", "Xoá bước Giám đốc ở nhánh Từ 20 triệu", "Kế toán trưởng (Từ 20 triệu): Từ chối → Bước ngay trước, trước là Người lập". Quá ba câu thì dòng thứ tư mờ "và 2 thay đổi khác" (chữ, không gập; đủ câu ở khung phải). Bản chuyển tự động (mục 4b) ghi "Chuyển sang sơ đồ từ luồng theo cấp, không đổi ai duyệt", người làm "Hệ thống". Bản lưu theo cách cũ (schema 1) ghi "Lưu theo cách cũ (theo cấp)".
  - **Bật/Tắt Cần duyệt**: tên là việc; dòng Tắt có một câu hậu quả "Gửi duyệt thành Xác nhận; chứng từ đang chờ vẫn đi tiếp theo luồng".
  - **Đổi tham số**: mỗi tham số một câu "Cho nhận vượt số lượng đặt: 5% → 10%" (`43`).
- **Phải: khung xem bản** (bản được chọn; mở trang thì bản đang dùng chọn sẵn). Đầu khung một hàng: "Bản 7", chip, dòng phụ "Lưu 14/12/2026 09:40 bởi Phạm Quốc Bảo, 8 bước"; bên phải nút nhóm "Xem bản này | So với Bản 6" và, ở bản đang dùng, "Sửa ở Luồng duyệt" (sang tab Luồng duyệt). Dưới là **sơ đồ chỉ đọc** vẽ bằng đúng khung sơ đồ của tab Luồng duyệt (`canvas.tsx`, chế độ `readonly`: không "+", không menu từ chối, bấm thẻ không mở bảng cấu hình mà chỉ chọn; rê thẻ vẫn hiện đường từ chối).
- **Bản cũ** (`41`): chip "Chỉ đọc" xám; dòng phụ nói nó đã chạy khi nào: "Dùng từ 02/12 đến 13/12/2026, lưu bởi Phạm Quốc Bảo. Chứng từ gửi trong khoảng đó đi theo bản này." Nút nhóm thành "Xem bản này | So với bản đang dùng".
- **So hai bản** (`42`): bấm "So với …" thì đầu khung thành "Bản 7 so với [Bản 6 ▾]" (chọn được mọi bản schema 2). Một dải dưới đầu khung: chú giải "Thêm 3, Xoá 1, Sửa 1" (ô màu) và các câu thay đổi đầy đủ, mỗi câu bấm được để cuộn sơ đồ tới chỗ đó. Sơ đồ vẽ **bản hợp** của hai bản: nút thêm viền xanh lá 2px, nút xoá nằm đúng chỗ cũ viền đứt đỏ, tên gạch ngang, nút sửa viền hổ phách và dòng đã đổi tô hổ phách (dòng hai hay dòng "Từ chối →"); nhãn nhánh thêm hay đổi tô cùng màu. Ba màu này là màu trạng thái, không phải màu nhấn; `--primary` chỉ còn ở chỗ chọn. Bản schema 1 không so được: mục chọn bản mờ, gợi ý "Bản lưu theo cách cũ, chỉ xem được".
- **Bản schema 1** (bản 1–3 của các loại có từ trước): khung phải là danh sách cấp đánh số (cấp, ai duyệt, điều kiện bỏ qua), không vẽ sơ đồ; luồng "trường hợp" cũ đã lưu trữ hiện như các bản của một luồng riêng tên cũ của nó.
- **Dòng không phải bản** (Cần duyệt, tham số): theo luật Nhật ký, bấm mở ngăn chung "Chi tiết thao tác" (`event-detail.tsx`, route con `log/:eventId`, cần `settings:audit.events` `read`; không có thì dòng là chữ, không đường dẫn). `43` vẽ ngăn này với bảng Tham số, Trạng thái, Trước, Sau và câu "Chứng từ tạo từ 14/12/2026 10:12 dùng giá trị mới; chứng từ tạo trước giữ giá trị cũ." Khung phải giữ bản đang chọn.
- **Không có nút khôi phục bản cũ.** Lý do: chủ dự án đã bỏ nút khôi phục (bộ nhớ "Reference, not copy"); và về an toàn thì không cần: lượt đang chạy giữ ảnh chụp riêng (6.5), nên muốn quay lại người dùng xem bản cũ cạnh bản đang sửa rồi sửa lại trên tab Luồng duyệt, hoặc hỏi AI "dựng lại như Bản 5" (đề xuất chưa lưu như mọi đề xuất AI). Nếu điều phối muốn có, phương án an toàn ở Đ4-3.
- **Trống** (`44`, loại chưa từng có luồng, không đổi gì): khối dạy giữa vùng tab: biểu tượng lớn, "Chưa có thay đổi nào ở Phiếu nhập kho", ba việc sẽ ghi dòng ở đây, nút chính "Dựng luồng duyệt" (sang tab Luồng duyệt). Lọc không ra dòng nào: một dòng trong cột trái "Không có thay đổi nào khớp bộ lọc" và "Xoá bộ lọc".
- **Đang tải** (`45`): sáu dòng khung xương bên trái, khung xương sơ đồ bên phải; hai nửa tải riêng. **Lỗi**: danh sách không tải được thì khối lỗi thay danh sách, có "Thử lại"; một bản không đọc được thì lỗi chỉ trong khung phải (`46`), danh sách vẫn dùng.
- **Địa chỉ**: `…/flows/:type?tab=log&version=5&compare=6`; tải lại trang giữ bản và chỗ so. Ngăn chi tiết: `…/flows/:type/log/:eventId?tab=log`.

**768** (`41-768`, `42-768`): danh sách cả bề ngang; bấm một bản thì khung xem bản nổi đè bên phải (`min(680px, 100% − 48px)`, có bóng, nút quay lại), như bảng cấu hình ở 768. Mở trang không tự mở khung. **390**: danh sách cả màn, dòng ≥ 44px; bấm một bản thì khung xem bản phủ toàn màn, có mũi tên về Nhật ký; sơ đồ thành danh sách dọc như tab Luồng duyệt (5.7), dòng thêm nền xanh lá nhạt, dòng xoá nền đỏ nhạt và tên gạch ngang, dòng sửa nền hổ phách nhạt; nút nhóm Xem/So chiếm cả hàng. **1024**: như 1440, cột trái 340px.

#### Tóm tắt thay đổi bằng lời

- Hàm thuần `diffFlows(before, after)` trong gói `packages/approval-graph` (cạnh `checkFlow`, `routeOf`): so theo id nút trên sơ đồ có cấu trúc, trả danh sách `{ op: 'add' | 'remove' | 'change', node, branch?, field?, from?, to? }`. Thêm một nút mở nhánh kèm các bước bên trong là **một** thay đổi ("Thêm Song song … : A và B"), không một câu mỗi bước. Đổi mốc Theo khoảng tiền là "Đổi mốc 10 triệu thành 20 triệu"; thêm mốc là "Thêm mốc 1 triệu ở Tổng thanh toán". Trường được so ở bước: tên, ai duyệt, cần một/tất cả, hạn và quá hạn thì, Từ chối →, gửi lại. Thứ tự câu theo thứ tự đọc của sơ đồ (mục 9).
- Câu chữ dựng ở trình duyệt từ mã thay đổi (khoá dịch `luongDuyet.log.change.*` trong `client/locales/`), server không gửi câu tiếng Việt. Chỗ ghi một nhánh dùng nhãn nhánh của bản sau (bản trước, nếu nhánh bị xoá).
- Bản hợp để so: `mergeFlows(before, after)` cũng trong gói, giữ nút xoá ở chỗ cũ của nó (sau nút đứng trước nó trong cùng nhánh), rồi đưa vào bố cục `layoutFlow` như mọi sơ đồ.

#### API (theo `http-api.md`: camelCase, `{ data }`, `ApiError`, `apiValidator()`, `describeRoute()`, `auth.required()` và quyền trên đúng đường dẫn)

Mới:

- `GET /process/types/:type/log?cursor=&limit=30&kinds=flow,active,parameters&actorId=&from=&to=` (`settings:process` `read`; logic trong service của quy trình duyệt). Trả `{ data: [{ id, kind: 'flowVersion' | 'flowActive' | 'parameters', at, actor: { id, name } | null, flowId?, version?, schema?, current?, changes: Change[], more: number, eventId? }], meta: { nextCursor } }`. Ba nguồn gộp theo `(at, id)` giảm dần: `approvalFlowVersions` của mọi luồng của loại (kèm `changes` = `diffFlows` với bản liền trước, tối đa ba, `more` là số còn lại), dòng audit `approval.flowUpdate`/`approval.flowCreate` có `fields.active` (chỉ mục `(objectType, objectId, occurredAt)` đã có), `processParameterVersions` của loại (khác nhau từng tham số so với bản trước; chỉ mục unique `(type, version)` đã có). Mỗi nguồn đọc `limit + 1` dòng sau con trỏ rồi gộp, nên một trang là ba lần đọc theo chỉ mục. `eventId` là dòng audit để mở "Chi tiết thao tác". Lỗi: 404 `TYPE_NOT_FOUND`, 400 khi `kinds` sai. Test: đã đăng nhập, chưa đăng nhập (401), không có `read` (403), con trỏ qua ranh giới hai nguồn cùng giờ.
- `GET /approvals/types/:type/flowVersions/:version/changes?against=` (`read`): đủ danh sách thay đổi của một bản so với `against` (mặc định bản liền trước), cho dải câu của khung so và chỗ "và 2 thay đổi khác". Trình duyệt cũng tự `diffFlows` được từ hai bản đã tải; route này để không phải tải hai sơ đồ chỉ để đọc câu, và để công cụ AI dùng chung.

Đổi:

- `GET /approvals/flows/:flowId/versions/:version`: thêm `savedByName`, `usedFrom`, `usedTo` (từ `savedAt` của bản này và bản sau) cho dòng "Dùng từ … đến …". Bản không đổi nên trả `Cache-Control: private, max-age=31536000, immutable`; trình duyệt giữ trong bộ nhớ đệm truy vấn không hạn.
- `GET /approvals/types/:type/flowVersions`: giữ một bản phát hành rồi bỏ, vì tab Nhật ký chuyển sang `…/log`.
- `PUT /process/types/:type/parameters` giữ nguyên hợp đồng (`values`, `expectedVersion`, 409 khi cũ, 400 `INVALID_VALUE`); thêm `Idempotency-Key` theo luật Standard submissions nếu chưa có, và 409 trả `details: { version, savedByName, savedAt, values }` để trang đặt lại phần đã sửa lên bản mới mà không gọi thêm.
- `GET /process/types/:type`: thêm cho mỗi `followUps` dòng `retry.attempts` (đã có `attempts`) và `on` dạng mảng; bỏ `stats`, `statusCounts` khỏi phản hồi (chỉ chỗ cấu hình đọc route này; số vận hành ở Lượt chạy). `parameters[]` thêm `binding: { state } | { transition }` để cột xếp tham số vào khối mà không phải dò `parameterConfiguration`.

#### Hiệu năng (≤ 100 ms mỗi thao tác, đo trên PG với dữ liệu thật như `.agents/rules/performance.md`)

- Tab Trạng thái không gọi thêm route nào: `GET /process/types/:type` đã tải khi mở trang. Sơ đồ ELK tính một lần khi mở tab (bất đồng bộ, ngoài ngân sách thao tác), không tính lại khi gõ: gõ tham số chỉ vẽ lại một khối (`memo` theo tham số) và viền của một nút. Kiểm giá trị đồng bộ, dưới 1 ms.
- Nhật ký: trang đầu 30 dòng là một yêu cầu (ba lần đọc theo chỉ mục, `diffFlows` trên ≤ 31 sơ đồ ≤ 80 nút: dưới 10 ms ở server). Trang sau tải khi cuộn tới đáy (`IntersectionObserver`, như `TrailList`); không vẽ ảo, vì nhật ký của một loại hiếm khi quá vài trăm dòng và mỗi dòng là chữ thường.
- Chọn một bản: sơ đồ đã đệm thì vẽ ngay (`layoutFlow` dưới 1 ms với 80 nút); chưa thì tải trước khi rê hoặc tiêu điểm vào dòng (150 ms trễ), giữ sơ đồ cũ trên màn trong lúc chờ, không màn trắng. So hai bản: `mergeFlows` + `diffFlows` + bố cục dưới 3 ms với 80 nút.
- Test chặn trong Playwright (cùng bộ đo đợt 2): chọn bản, bật So với, đổi bản so, gõ một tham số, đều dưới 100 ms với luồng 40 bước và 60 bản.

#### Danh sách bản vẽ (`mock-v4/`)

| File                        | Màn và trạng thái                                                                                                    |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 30-trang-thai               | Đơn mua hàng (dữ liệu minh hoạ: hôm nay chưa loại nào khai báo `execution`), chọn Đang thực hiện, khối của nó tô nền |
| 31-trang-thai-dang-sua      | Sửa ba tham số, một ô sai, thanh lưu "Còn 1 ô sai."; 768 và 390: thanh lưu dính đáy                                  |
| 32-trang-thai-viec-lam-tiep | Phiếu kết chuyển cuối kỳ: không tham số, hai việc tự làm thật (Ghi bút toán kết chuyển, Hoàn tất việc huỷ)           |
| 33-trang-thai-trong         | Phiếu nhập kho tắt Cần duyệt: không có gì để chỉnh; Chờ duyệt, Bị trả lại mờ; cạnh Xác nhận                          |
| 34-trang-thai-chi-xem       | Không có quyền Tham số: giá trị là chữ, không thanh lưu                                                              |
| 35-trang-thai-dang-tai      | Khung xương                                                                                                          |
| 36-trang-thai-loi           | Không tải được                                                                                                       |
| 37-trang-thai-xung-dot      | Người khác vừa lưu (409): đã nạp bản của họ, phần mình sửa còn                                                       |
| 40-nhat-ky                  | Hoá đơn mua hàng: dòng thời gian bản, Cần duyệt; Bản 7 đang dùng trên sơ đồ chỉ đọc                                  |
| 41-nhat-ky-ban-cu           | Bản 5, chỉ đọc, "Dùng từ 02/12 đến 13/12"; 768: khung nổi đè; 390: toàn màn                                          |
| 42-nhat-ky-so-sanh          | Bản 7 so với Bản 6: thêm xanh lá, xoá đỏ đứt gạch, sửa hổ phách; dải câu bấm được                                    |
| 43-nhat-ky-tham-so          | Đơn mua hàng lọc Tham số: dòng tham số mở "Chi tiết thao tác" (bảng Trước/Sau)                                       |
| 44-nhat-ky-trong            | Loại chưa có thay đổi: khối dạy và "Dựng luồng duyệt"                                                                |
| 45-nhat-ky-dang-tai         | Khung xương hai nửa                                                                                                  |
| 46-nhat-ky-loi              | Danh sách dùng được, Bản 6 không đọc được: lỗi trong khung phải                                                      |

## 5b. AI trong trang luồng

Dùng plugin Agents đã có (`@nocobase/app-plugin-agents`, `.agents/rules/agents.md`). Không dựng khung chat thứ hai: hỏi đáp và sửa bằng lời diễn ra trong khung của plugin (mở từ ✦ trên đầu app hoặc nút "Hỏi AI" của trang); ứng dụng chỉ góp ngữ cảnh trang, công cụ phía server và thẻ hiển thị kết quả công cụ. **AI không bao giờ lưu luồng.**

### 5b.1 Ai thấy lối AI

Nút "Hỏi AI", mục "Tả bằng lời…" của menu "+" và ô Tả bằng lời của trang trống chỉ hiện khi cả ba đúng: plugin chạy và có model chat (`GET agents/models` có ít nhất một service có ít nhất một model chat, đúng luật effectiveChat của plugin; plugin beta.26 không có route `agents/defaultModels`); người dùng được chat (quyền `erp.assistant` `use`, cùng điều kiện với ✦ trong `client/agents/agent-header-action.tsx`); với hai lối dựng luồng thì thêm quyền sửa luồng (`settings:process` `approvalFlows`). Thiếu thì lối đó không có trên màn (bản vẽ 05, 19), không nút mờ. Người chỉ có quyền đọc luồng vẫn hỏi đáp được, AI nói rõ mình không đề xuất sửa được cho họ.

### 5b.2 Trang nói gì với khung AI

- `useAgentContext({ items: [{ kind: 'approvalFlow', id: type, label: 'Luồng duyệt: Hoá đơn mua hàng' }] })`: khung AI biết trang đang ở luồng nào; server phân giải kind này (`conversations.contextKinds.register('approvalFlow', …)`) thành luồng ĐÃ LƯU, có kiểm quyền đọc.
- Bản đang sửa (chưa lưu) đi bằng ngữ cảnh giao diện: `useChatUIContextSource({ kind: 'approval-flow-draft', id: type, getSnapshot })` trả `{ graph, revision, issues }` (sơ đồ đang sửa, số lần sửa, kết quả `checkFlow`). Nút "Hỏi AI" chọn nguồn này (`useChatSources().selectUI`) rồi mở khung; chip ngữ cảnh "Luồng duyệt: Hoá đơn mua hàng, bản đang sửa" nằm trong ô soạn của plugin, người dùng bỏ được. Ảnh chụp dưới 64 KiB (80 nút đủ chỗ).
- "Hỏi AI" của ngăn một lượt chạy kẹt dùng `AskAgentButton` với ngữ cảnh lượt chạy và câu soạn sẵn "Vì sao chứng từ này kẹt, làm gì để đi tiếp?" (không tự gửi).

### 5b.3 Công cụ phía server

Đăng ký trong một nhà cung cấp mới `server/agents/approval-provider.ts`, theo cách `reports-provider.ts` đang làm: một phạm vi công cụ `approval-flows` gắn vào cuộc trò chuyện có ngữ cảnh `approvalFlow`, và hành động `approval.flows` trong `agents.actions.provide` (bật mặc định). Mọi công cụ chạy bằng quyền của người đang chat; câu trả lời công cụ chỉ chứa điều người đó được xem.

| Công cụ                 | Làm gì                                                                                                                                                                                                                     | Quyền                                                                                             | Ghi                             |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------- |
| `approval_flow_read`    | Đọc luồng đã lưu của một loại: sơ đồ, tên bước, tên trường, ai giữ vai trò hôm nay, kết quả `checkFlow`. Bản đang sửa thì AI đọc từ ngữ cảnh giao diện, không cần công cụ.                                                 | `settings:process` `read`                                                                         | Không                           |
| `approval_route`        | `resolve` một chứng từ (`documentNo`) hoặc giá trị nhập (`values`) qua sơ đồ (đã lưu, hoặc `graph` của bản đang sửa): nhánh chọn, giá trị, người duyệt từng bước hôm nay, có uỷ quyền thì người nhận.                      | `settings:process` `read`; với `documentNo` thêm quyền xem chứng từ đó (phạm vi bản ghi của loại) | Không                           |
| `approval_run_status`   | Một lượt chạy theo số chứng từ: bước đang chờ, ai, chờ bao lâu, hạn, lý do Kẹt (6.6), việc làm tiếp lỗi.                                                                                                                   | `settings:process` `read` (như tab Lượt chạy) và quyền xem chứng từ đó                            | Không                           |
| `approval_flow_propose` | Nhận sơ đồ đề xuất (schema 2) và một dòng tóm tắt mỗi thay đổi; chạy `normalizeFlow` và `checkFlow` như khi lưu; trả `{ graph, issues, changes, baseRevision }`. Vai trò, trường lạ thì trả lỗi để AI hỏi lại, không đoán. | `settings:process` `approvalFlows` và `erp.assistant` `use`                                       | **Không**: không có công cụ lưu |

Câu "luồng này có lỗ hổng gì?" dùng `approval_flow_read` (lỗi, lưu ý) cộng suy luận của model trên sơ đồ (người lập có thể tự duyệt, nhánh thiếu bước, vai trò trống ở đơn vị nào). Hướng dẫn cho model (system prompt của phạm vi): trả lời ngắn bằng tiếng Việt, gọi tên bước và nhánh như trên sơ đồ, không nêu số phiếu, chưa rõ thì hỏi lại đúng điều chưa rõ, không bao giờ nói "đã lưu".

### 5b.4 Thẻ kết quả và cách đề xuất lên sơ đồ

Đăng ký bằng `agents.toolRenderers.add`; thẻ xử lý mọi trạng thái công cụ (đang gõ, chờ, xong, lỗi, bị từ chối), không đọc kết quả dở.

- **Đường đi** (`approval_route`): các bước đánh số với người duyệt, nút "Xem trên sơ đồ" bật Thử với giá trị đó trên trang (đầu trang thành "Tổng thanh toán 30.000.000"), bấm rồi thì nút thành "Đang tô trên sơ đồ" (bản vẽ 16).
- **Đề xuất** (`approval_flow_propose`): tiêu đề "Đã đặt lên sơ đồ, chưa lưu", mỗi thay đổi một dòng, dòng kiểm ("Không có lỗi" hoặc "Còn 1 lỗi: …"), nút "Bỏ đề xuất" (trả sơ đồ về đúng bản trước đề xuất, như một lần Hoàn tác), trên điện thoại thêm "Xem sơ đồ". Khi thẻ tới và `baseRevision` bằng số lần sửa hiện tại của trang (người dùng không sửa tay từ lúc hỏi), thẻ đặt đề xuất vào bản đang sửa ngay: nút mới và nhánh mới viền màu chính, thanh lưu "Đã sửa 4 chỗ" (bản vẽ 17). Nếu người dùng đã sửa tay sau khi hỏi, thẻ không tự đặt mà hiện nút "Đặt lên sơ đồ (thay các sửa chưa lưu)". Đề xuất chỉ được đặt từ đúng tin nhắn đã hỏi trên trang này (`context.sourceContext` của plugin), không từ một cuộc trò chuyện khác hay một trang khác.
- **Hỏi lại**: khi câu chưa đủ (bản vẽ 18), AI trả lời bằng chữ thường, đánh số đúng những điều cần biết, nói "Sơ đồ chưa đổi gì"; không thẻ.
- Lưu luôn là nút "Lưu luồng" của trang, ghi Nhật ký như sửa tay (người lưu là người bấm).

### 5b.5 Ô Tả bằng lời của trang trống và mục "Tả bằng lời…"

Không qua cuộc trò chuyện: gọi `POST /process/types/:type/draft { text }` (đã có, cần `approvalFlows` và `erp.assistant` `use`, chạy nền qua `onlineAgent.background`), nay trả `{ graph, changes, question? }` schema 2 qua cùng `normalizeFlow` và `checkFlow`. Có `graph` thì đặt lên sơ đồ như đề xuất ở trên; có `question` thì câu hỏi hiện ngay dưới ô, chữ người dùng giữ nguyên để gõ thêm. Không model chat thì lối này không hiện (5b.1). Mục "Tả bằng lời…" của menu "+" gửi thêm vị trí ("cuối nhánh Từ 1 đến dưới 20 triệu") để AI chỉ thêm ở đó.

## 6. Bộ chạy (`server/approval/service.ts`)

### 6.1 Gửi duyệt: dịch sơ đồ thành kế hoạch

`prepareSubmit` đọc phiên bản đang dùng của luồng (một luồng mỗi loại). Nếu `schema = 2`, hàm thuần `routeOf(graph, record, snapshot)` đi từ Bắt đầu:

- Điều kiện: chọn nhánh như mục 3.1 (bỏ nhánh tạm tắt), đi tiếp trong nhánh, tới Chỗ gộp thì đi tiếp sau Chỗ gộp.
- Song song: đi mọi nhánh.
- Bước duyệt: thêm một bước vào kế hoạch, với `after` = các bước ngay trước nó trên đường (sau một Song song là bước cuối của mọi nhánh).
- Nhánh có `end = 'approve'` ("Duyệt xong luôn"): hết nhánh thì dừng đường, các nút sau Chỗ gộp không tính. `end = 'refuse'` ("Không cho gửi"): từ chối Gửi duyệt với `DocumentError('APPROVAL_REFUSED', refuseMessage)`, như `APPROVERS_NOT_FOUND`.

Kết quả là `RunLevel[]` như hôm nay, thêm `node` (id bước), `after: number[]`, cộng `state.route = { nodes: string[], choices: { [forkId]: branchKey }, values: { [field]: value } }` để Lượt chạy vẽ được đường và giá trị lúc gửi. Phần người duyệt, nhóm rỗng, "Không tìm được ai" giữ nguyên cách tính.

Vì mọi điều kiện quyết lúc gửi, lượt chạy không cần sơ đồ nữa; nó chỉ là một sơ đồ nhỏ các bước với `after`. Lượt chạy cũ (schema 1) đọc như `after = [index - 1]`: cùng một bộ chạy cho cả hai.

### 6.2 Đi tiếp

- **Bước đang chờ** là bước `waiting` có mọi bước trong `after` đã `passed`, `carried` hoặc `skipped`. `activate` mở việc cho mọi bước như vậy; `approvalRuns.active` ghi danh sách, `level` ghi số nhỏ nhất.
- `progress` duyệt từng bước đang chờ (thay vì một `run.level`): bước qua thì mở các bước giờ đã đủ điều kiện; hết bước đang chờ và mọi bước đã qua hoặc bỏ qua thì lượt chạy Đã duyệt.
- **Người duyệt trùng**: tự ghi "đã duyệt" chỉ khi người đó đã duyệt ở một bước **tổ tiên** (đi ngược theo `after`), không tính bước ở nhánh song song bên cạnh: hai nhánh song song là hai ý kiến độc lập.
- Khoá giữ nguyên thứ tự `doc_registry` rồi `approvalRuns`. Hai người ở hai nhánh song song quyết cùng lúc thì nối đuôi nhau trên khoá dòng lượt chạy; người sau thấy trạng thái người trước đã ghi, nên Chỗ gộp chỉ mở bước sau đúng một lần (test bắt buộc).

### 6.3 Từ chối và trả về

- `end`: kết thúc lượt chạy, mọi việc còn mở ở mọi nhánh sang Đã huỷ.
- `submitter`: trả về người lập, mọi việc còn mở ở mọi nhánh sang Không cần quyết.
- `previous`: trở lại các bước trong `after` của bước từ chối. Mọi bước là hậu duệ của chúng (gồm cả nhánh song song bên cạnh nếu đích nằm trước chỗ mở Song song) về `waiting`, việc còn mở của chúng sang Không cần quyết.
- `choose`: người từ chối chọn một bước **tổ tiên** đã qua; luật đặt lại như `previous`. Không chọn được bước ở nhánh bên cạnh.
- `step` (bản 2.1): trở lại bước `returnStep`, luật đặt lại như `previous`. Lúc gửi, `routeOf` dịch `returnStep` thành chỉ số bước trong lượt chạy (ảnh chụp `state`), nên bộ chạy chỉ thấy một chỉ số như `choose`. Bước đích bị bỏ qua lúc chạy (không tìm được ai, "Bỏ qua bước này") thì về bước tổ tiên đã qua gần nhất trước nó; không còn bước nào thì về người lập theo `resubmit`.

### 6.4 Gửi lại (`resubmit`)

- `restart`: như lần gửi đầu, tính lại đường từ đầu.
- `resume`: tính lại đường trên **phiên bản cũ** với chứng từ mới sửa. Nếu bước đã từ chối vẫn nằm trên đường mới: các bước tổ tiên của nó, và các bước ở nhánh song song bên cạnh đã qua, giữ `carried`; từ bước từ chối trở đi chạy lại. Nếu người lập sửa làm đường đổi và bước đã từ chối không còn trên đường: chạy lại từ đầu, lượt chạy ghi lý do "Đường đổi sau khi sửa".

### 6.5 Phiên bản

Lượt chạy đang mở giữ ảnh chụp lúc gửi (`state`) và `flowVersionId`. Lưu luồng không đụng tới chúng. Gửi lại kiểu `resume` dùng phiên bản cũ (6.4), như hôm nay.

### 6.6 Kẹt

Một lượt chạy **kẹt** khi có bước đang chờ mà: (a) đã quá hạn và bước đặt "Quá hạn thì: Không làm gì", hoặc (b) mọi người còn việc mở ở bước đó đang bị khoá hoặc không còn trong đơn vị, hoặc (c) không có hạn và đã chờ quá 3 lần thời gian trung bình 30 ngày của bước đó (tối thiểu 3 ngày). Tính trong câu lọc Lượt chạy, không ghi thêm cột. Câu lý do và nút xử lý chỉ dùng khả năng đã có: Uỷ quyền cho người khác kèm chuyển việc đang chờ, Sửa bước này (đặt hạn), Chọn người giữ vai trò (sang Vai trò). Quản trị không tự quyết thay người duyệt.

## 7. Hiển thị bước đang chờ khi có song song

- **Hộp thư**: không đổi cách hiện một việc (mỗi việc là của một bước). Dòng "đã gửi" của người lập ghi các bước đang chờ nối bằng "và": "Đang chờ Giám đốc tài chính và Trưởng phòng Mua hàng". Quá hai bước: "Đang chờ 3 bước song song".
- **Tiến trình duyệt trên chứng từ** (`ApprovalProgress`): các bước vẽ theo thứ tự trên đường; các bước song song đặt cạnh nhau trong một hàng có nhãn "Song song" (trên điện thoại thì xếp dưới nhau, thụt vào). Không đổi props của thành phần; dữ liệu `levels` có thêm `after`, `node`.
- **Lượt chạy**: cột Đang ở như Hộp thư; sơ đồ trong ngăn tô mọi bước đang chờ màu vàng.
- **Thông báo**: không đổi, vì mỗi việc vẫn là của một người ở một bước.

## 8. API

Đổi:

- `GET /process/types`: mỗi loại trả `flow { steps, branches, summary, issues }` thay cho danh sách `flows`. Bản 2: KHÔNG trả `waiting`, `overdue`, `stuck`, `attention` (bảng Luồng duyệt không còn số).
- `GET /process/types/:type`: trả luồng schema 2, phiên bản, ai sửa lúc nào, `issues` cần dữ liệu server (chỉ W1 vai trò trống). Không số 30 ngày.
- `POST /process/types/:type/resolve`: nhận `definition` (sơ đồ đang sửa) và `values` hoặc `documentId`; trả `route` (nút, nhánh chọn, giá trị), người duyệt từng bước trên đường, hoặc `refused`. Dùng chung cho Thử với chứng từ và công cụ AI `approval_route`. Bản 2.1: nhận thêm `rejectAt` (id bước) và trả `rejected { target: 'submitter' | 'end' | stepId, resubmit, reset: stepId[] }`, để AI trả lời được "kế toán trưởng từ chối thì sao?"; trang luồng tự tính phần này ở trình duyệt (5.6).
- `GET /process/suggestions`: bốn mẫu cố định (5.2), không lý do kèm số, bỏ `lowEffect`.
- `POST /process/types/:type/draft` (Tả bằng lời): nhận `{ text, at? }` (`at` là vị trí cạnh khi gọi từ menu "+"), trả `{ graph, changes, question? }` schema 2 qua `normalizeFlow` và `checkFlow` (5b.5).
- `GET /process/types/:type/runs` thay bằng `GET /process/runs?view=waiting|stuck|failed|done|all&type=&search=&cursor=` (mọi loại). Mỗi dòng có `active: [{ index, title }]`, `waitingSince`, `overdue`, `stuck`.
- `GET /process/types/:type/runs/:id` thành `GET /process/runs/:id`: thêm `route`, `levels[].after`, `levels[].node`, `stuckReason`.
- `GET /approvals/documents/:type/:id/progress`: `levels[].after`, `levels[].node`, `active`.
- `GET /approvals/tasks?view=submitted`: `level` thành `active: [{ index, title }]` (giữ `level` là bước đầu, một bản phát hành).
- `GET /approvals/flows/:flowId/versions/:version`: trả cả schema 1 và 2 (đọc Nhật ký).

Mới:

- `GET /approvals/types/:type/flow` và `PUT /approvals/types/:type/flow { definition, expectedVersion }` (`approvalFlows`, `Idempotency-Key`, 409 `FLOW_CONFLICT`, 400 `FLOW_INVALID` với `details.node` và `details.code`). Bật hoặc tắt Cần duyệt cũng qua `PUT` (`active`).
- `GET /process/roleHolders?type=` : ai giữ từng vai trò mà luồng dùng, theo đơn vị (ảnh và tên trên thẻ bước, lưu ý W1).
- `POST /approvals/admin/replaceApprover { fromUserId, toUserId, moveOpen }` và `GET …/preview?fromUserId=`: Thay hẳn một người. Cần `approvalFlows` và `delegations`; một giao dịch cho mọi luồng; mỗi luồng một phiên bản mới; việc đang chờ chuyển như `transfer` có ghi lý do.

- Công cụ AI `approval_flow_read`, `approval_route`, `approval_run_status`, `approval_flow_propose` (5b.3): đăng ký với plugin Agents, không phải route HTTP mới; logic nằm trong service của quy trình duyệt, dùng lại `resolve`, `checkFlow`, `normalizeFlow`.
- Uỷ quyền: `GET /approvals/admin/lockedApprovers` (`delegations`): người bị khoá tài khoản mà còn nằm trong luồng hoặc còn việc chờ, cho gợi ý của tab Uỷ quyền (5.8).

Bỏ khỏi chỗ cấu hình (bản 2): `POST /process/types/:type/impact`, `GET /process/types/:type/valueCounts`, và việc trang luồng gọi `GET /process/types/:type/stepStats`. `stepStats` chỉ còn dùng nội bộ để tính Kẹt (6.6); nếu không còn ai gọi qua HTTP thì bỏ route. Migration chỉ mục `approvalTasks (type, createdAt)` giữ cho Lượt chạy.

Bỏ (cùng bản dựng, chỉ ứng dụng này gọi): `POST /approvals/flows`, `PATCH /approvals/flows/:flowId`, `DELETE /approvals/flows/:flowId`, `PUT /approvals/types/:type/flowOrder`, `POST /approvals/types/:type/defaultFlow`. `GET /approvals/flows` giữ để đọc lịch sử, trả cả dòng đã lưu trữ.

## 9. Bàn phím

- **Tab / Shift+Tab**: đi qua nút theo thứ tự đọc (trên xuống; trong nút mở nhánh thì hết nhánh trái mới sang nhánh phải), xen giữa là các "+". Vào sơ đồ thì tiêu điểm đặt ở Bắt đầu.
- **Mũi tên**: lên, xuống theo cạnh; trái, phải sang nhánh bên cạnh cùng tầng.
- **Enter**: trên nút thì mở bảng cấu hình (tiêu điểm vào ô đầu); trên "+" thì mở menu (mũi tên chọn mục, Enter thêm).
- **Delete / Backspace**: xoá nút đang chọn (bước xoá ngay và hiện "Đã xoá bước Kế toán trưởng. Hoàn tác" 6 giây; nút mở nhánh hỏi giữ nhánh nào). Không xoá được Bắt đầu, Kết thúc, Chỗ gộp.
- **Esc**: đóng menu; đóng bảng cấu hình (sơ đồ lấy lại bề ngang) và trả tiêu điểm về nút; lần nữa thì bỏ chọn.
- **Tab qua cạnh** cũng hiện "+" của cạnh đó (như rê chuột), để người dùng bàn phím thêm được nút ở mọi chỗ.
- **Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z**: hoàn tác, làm lại trong phiên sửa (50 bước).
- **Ctrl/Cmd+S**: Lưu luồng khi không còn lỗi.

## 10. Hiệu năng (đọc `.agents/rules/performance.md`; mỗi thao tác ≤ 100 ms với 40 bước)

- **Bố cục tự tính, không dùng ELK cho sơ đồ này.** Sơ đồ nối tiếp–song song bố trí được bằng một lượt đệ quy O(n) (đo bề rộng từng nhánh, đặt từ trên xuống), đồng bộ, dưới 1 ms với 80 nút. ELK (bất đồng bộ, chục ms) giữ cho sơ đồ trạng thái.
- Trạng thái sửa là một reducer bất biến theo id nút; mỗi nút React `memo` theo đối tượng nút của nó, nên sửa một bước chỉ vẽ lại bước đó và các cạnh đổi vị trí.
- `checkFlow` thuần, O(n + số điều kiện), chạy đồng bộ sau mỗi sửa (đo: dưới 2 ms với 80 nút); R6 (nhánh không bao giờ tới) so điều kiện từng cặp trong một nút, tối đa 10 nhánh.
- Thử với chứng từ: đường đi tính ở trình duyệt bằng cùng `routeOf` (thuần, dùng chung với server); chỉ người duyệt hôm nay cần server (`resolve`, chờ 300 ms sau thao tác cuối, giữ kết quả cũ trên màn trong lúc chờ).
- Bản 2 không còn số 30 ngày hay tác động nên trang luồng chỉ gọi server khi mở (luồng, `roleHolders`), khi thử (`resolve`) và khi lưu.
- Ảnh chụp bản đang sửa cho khung AI chỉ tạo lúc gửi tin (đọc reducer, không theo dõi từng sửa). Đặt một đề xuất AI là một lần thay trạng thái reducer (một bước hoàn tác), cùng ngân sách 100 ms.
- Thu phóng và kéo do React Flow lo (không vẽ lại nút). Chỉ bật `onlyRenderVisibleElements` khi quá 60 nút.
- Hàm `routeOf`, `checkFlow`, bố cục và kiểu dữ liệu sơ đồ nằm trong một gói nội bộ (`packages/approval-graph`, theo `.agents/rules/workspace.md`) để server và trình duyệt dùng chung một mã.
- Test chặn: dựng 40 bước, đo thêm nút, sửa ô, chọn nút, thử chứng từ đều dưới 100 ms trong Playwright (như các test hiệu năng đã có).

## 11. Dùng lại sơ đồ có sẵn

- Dùng **`@xyflow/react`** qua `FlowDiagram` (`client/components/flow-diagram.tsx`): khung, kéo, thu phóng, `Controls`, cách tô một đường (`revealRoute` trong `flow-layout.ts`), viền và màu cạnh, `BodyPortal` cho bong bóng. Thêm vào nó một chế độ nhận vị trí tính sẵn (bỏ qua ELK) và kiểu nút tuỳ ý (thẻ nút, nhãn nhánh dạng chữ, chữ Bắt đầu/Kết thúc, "+"); không viết khung sơ đồ thứ hai.
- Thẻ bước dựng mới nhưng theo đường nét `FlowDiagramStep` (cùng bo góc, viền, cỡ chữ) để sơ đồ duyệt và sơ đồ trạng thái trông là một nhà.
- **`LifecycleDiagram`** giữ nguyên cho tab Trạng thái (sơ đồ trạng thái có tham số), không đổi.
- Không dùng `elkjs` cho sơ đồ duyệt (mục 10).
- Bộ sửa điều kiện dùng chung ("Conditions are sentences" trong `components.md`), `ChoiceSelect`, ô chọn người, `DataTable`, khung ngăn kéo, `SegmentedButtons` dùng lại nguyên.

**Ghi chú đợt 2 (2026-12-13): khung sơ đồ tự vẽ, không dùng `FlowDiagram` / `@xyflow/react`.** Lý do: (1) `FlowDiagram` tính vị trí bằng ELK bất đồng bộ, mà mục 10 đòi mỗi thao tác ≤ 100 ms và không chờ gì; (2) chế độ "nhận vị trí tính sẵn" cần nút tuỳ ý, nhãn nhánh dạng chữ, nút "+" và đường từ chối nét đứt tránh thẻ, tức là gần như viết lại khung, hơn là thêm một chế độ; (3) thẻ cao theo số dòng chữ (không cắt bằng "…"), nên chiều cao đến từ `layoutFlow(heightFor)` của gói, không từ khung. Sơ đồ là thẻ đặt tuyệt đối trên một SVG (`client/pages/settings/process/flow/canvas.tsx`), thu phóng bằng CSS scale, cuộn bằng thanh cuộn của trình duyệt. Thẻ giữ đúng nét của `FlowDiagramStep` (bo góc, viền, cỡ chữ 14/12). `LifecycleDiagram` vẫn là sơ đồ trạng thái ở tab Trạng thái, đặt trong tab chứ không mở ngăn kéo.

## 12. Đợt dựng

**Đợt 1: mô hình và bộ chạy (server, không đổi giao diện người duyệt).**

- Gói `approval-graph`: kiểu, `checkFlow`, `routeOf`, bố cục; test thuần.
- `normalizeFlow` schema 2, `prepareSubmit` qua `routeOf`, bộ chạy theo `after` (6.2–6.4), lượt chạy schema 1 chạy như cũ.
- Migration chuyển dữ liệu (mục 4b) với test `up`, `down` và test so kết quả 90 ngày.
- API `GET/PUT …/flow`, đổi `resolve`, `progress`, `tasks?view=submitted`; bỏ `impact`, `valueCounts` khỏi chỗ cấu hình. Test song song: hai người quyết cùng lúc, trả về qua Chỗ gộp, gửi lại `resume` đổi đường.
- Màn cũ không đọc được luồng schema 2, nên đợt 1 và đợt 2 phát hành cùng nhau; đợt 1 chỉ nằm trên nhánh làm việc.
- Bản 2.1: `returnTo: 'step'` với `returnStep`, luật R15 trong `checkFlow`, `routeOf` dịch `returnStep` thành chỉ số bước, đích bị bỏ qua thì lùi (6.3), `resolve` nhận `rejectAt`. Test: trả về bước trước chỗ mở Song song đặt lại cả nhánh bên cạnh; đích bị bỏ qua lúc chạy; R15 khi chuyển bước đích vào nhánh khác.

**Đợt 2: trang luồng (không AI).**

- Bảng Luồng duyệt (`mock-v2/01–03`), trang luồng (04–15, 19) ở 4 khổ: thẻ một loại, nhãn chữ, "+" theo rê và cuối nhánh, bảng cấu hình hai tab chỉ khi chọn, trạng thái kiểm trên đầu, Thử với chứng từ trên đầu, menu "+" ba mục, thanh lưu, bàn phím, hoàn tác, danh sách trên điện thoại.
- Bốn mẫu, Chép từ loại khác. Lối AI chưa có: trang trống như bản vẽ 05.
- Bản 2.1: dòng "Từ chối →" trên thẻ và trên điện thoại, menu đích tại chỗ (26), chọn một bước ở trên (27), đường từ chối khi rê/chọn (06, 08, 28), hai điểm kết thúc, "Giả sử … từ chối" khi thử (29).
- `roleHolders`, đo hiệu năng 40 bước, ui-audit 0 lỗi.

**Đợt 2b: AI trong trang luồng (sau đợt 2, trước đợt 3).**

- `server/agents/approval-provider.ts`: phạm vi công cụ, bốn công cụ (5b.3) với test quyền từng công cụ (người không có `approvalFlows` không gọi được `approval_flow_propose`; người không xem được chứng từ thì `approval_route`/`approval_run_status` theo số chứng từ trả "không có quyền"), kind ngữ cảnh `approvalFlow`, hướng dẫn cho model.
- Trang luồng: `useAgentContext`, nguồn ngữ cảnh bản đang sửa, nút Hỏi AI, mục "Tả bằng lời…", ô Tả bằng lời của trang trống (bản vẽ 04), `draft` trả schema 2 và `question`.
- Hai thẻ công cụ (Đường đi, Đề xuất), đặt đề xuất vào bản đang sửa theo `baseRevision`, "Bỏ đề xuất" là một bước hoàn tác.
- Ẩn mọi lối AI khi không có model hoặc không có quyền (bản vẽ 19): test với người chỉ có `settings:process` `read`, người có `erp.assistant` mà không `approvalFlows`, và máy không model chat.
- Chạy thật với một model (ứng dụng chưa từng gọi model cho Tả bằng lời, xem `.agents/rules/process.md`): ba câu mẫu của chủ dự án và câu "thêm giám đốc khi số tiền lớn" phải ra hỏi lại.

**Đợt 3: trông luồng.**

- Lượt chạy mọi loại, Kẹt, một lượt chạy (`mock-v2/20–23`); `ApprovalProgress` và Hộp thư hiện song song; "Hỏi AI" ở lượt chạy kẹt nếu đợt 2b đã có.
- Uỷ quyền với gợi ý người bị khoá (24), Thay hẳn một người (25) và API của nó.

**Đợt 4: tab Trạng thái và Nhật ký của trang luồng** (thiết kế 5.10, bản vẽ `mock-v4/30–46`; dựng sau khi điều phối duyệt và chốt Đ4-1 đến Đ4-5).

- Gói `approval-graph`: `diffFlows`, `mergeFlows` thuần, kèm test: thêm nút mở nhánh là một thay đổi, đổi mốc, xoá nhánh, đổi Từ chối →, nút xoá giữ chỗ cũ trong bản hợp, hai bản giống nhau ra rỗng.
- Server: `GET /process/types/:type/log` (gộp ba nguồn theo con trỏ), `GET …/flowVersions/:version/changes`, thêm `usedFrom`/`usedTo`/`savedByName` và `Cache-Control` cho `…/versions/:version`, 409 của `PUT …/parameters` trả bản mới trong `details`, `binding` cho `parameters[]`, bỏ `stats` và `statusCounts` khỏi `GET /process/types/:type` (kiểm không còn ai đọc). Test mỗi route: 200, 401, 403, và con trỏ qua ranh giới hai nguồn cùng giờ.
- Tab Trạng thái (`client/pages/settings/process/flow/states-tab.tsx`, thay `StateTab` trong `tabs.tsx`): hai cột, khối mỗi trạng thái ("Đi tiếp:", phần việc, tham số sửa thẳng, việc tự làm), chọn hai chiều với `LifecycleDiagram` qua `configuration`, thanh lưu riêng, 409, chỉ xem, trống, tải, lỗi; 768 xếp chồng, 390 chỉ cột. Bỏ `ProcessParametersDialog inline` khỏi tab (hộp thoại vẫn dùng ở nơi khác nếu còn).
- Tab Nhật ký (`log-tab.tsx`, thay `LogTab`): dòng thời gian với `FoldingFilterBar`, nhóm ngày dính, tải thêm khi cuộn; khung xem bản dùng `canvas.tsx` chế độ `readonly` và `phone.tsx` cho 390; chế độ so (bản hợp, ba màu, dải câu bấm được cuộn tới nút); dòng Cần duyệt/tham số mở "Chi tiết thao tác" qua route con `log/:eventId` (thêm tên quyền trang ở `page-permission-titles.ts`); địa chỉ `?tab=log&version=&compare=`.
- Khoá dịch `luongDuyet.states.*`, `luongDuyet.log.*` (cả câu thay đổi `luongDuyet.log.change.*`) ở en-US, vi-VN, zh-CN.
- Đo: bốn thao tác ở mục Hiệu năng của 5.10 dưới 100 ms trong Playwright; `scripts/ui-audit/run.mjs` 0 lỗi cho hai tab ở 4 khổ; bảng đối chiếu bản vẽ với bản dựng từng trạng thái trước khi báo xong.

## 13. Đối chiếu quy tắc

- Cỡ chữ chỉ 12, 13, 14, 20 (tiêu đề trang và ngăn kéo); không 17/18. Nút, ô, ô chọn, nút nhóm 32px; nút nhỏ trong dòng 28px; chip 20–24px; 44px khi chạm (`pointer-coarse`).
- Khoảng cách 4, 8, 12, 16, 24. Lề ngăn kéo 16.
- Không dấu "·" ở đâu; tách ý bằng dấu phẩy, chữ "và", hoặc cột.
- Không thẻ viền một bên; thẻ nút có viền đủ bốn cạnh; nút đang chọn viền màu chính cộng vòng 1px; nút sửa chưa lưu viền màu chính 1px; dòng điện thoại sửa chưa lưu có viền trong đủ bốn cạnh.
- Không gập: mọi mục bảng cấu hình mở sẵn; nhánh không có "n bước ›".
- Nút bo góc 8px (`--radius-control`), không viên thuốc. "+" trên cạnh là nút tròn biểu tượng (không có chữ, không phải nút viên thuốc có chữ); có nhãn cho trình đọc màn "Thêm nút ở đây".
- Không nút "Sửa": mọi ô sửa thẳng, thanh lưu hiện sau thay đổi đầu tiên.
- Một thanh cuộn dọc mỗi vùng: trang không cuộn; sơ đồ kéo; bảng cấu hình (khi mở) và khung AI cuộn riêng, cạnh nhau, không lồng. Menu "+" mở cạnh nút "+", không che nút đang nói tới; danh sách lỗi mở dưới trạng thái kiểm ở đầu trang; thanh lưu chiếm chỗ riêng ở chân, không đè sơ đồ.
- Bảng là `DataTable` (dòng 32, đầu 30, vạch cột mảnh, chữ 13, đầu 12/500).
- Màu: chỉ token. Trang luồng chỉ dùng slate, `--primary`, `--destructive` (5.2); `--tone-*` chỉ ở ô loại chứng từ đầu trang; màu trạng thái (vàng chờ, xanh lá đã duyệt) chỉ ở Lượt chạy.
- Biểu tượng lucide của app, tất cả xám: `UserCheck` (bước), `GitBranch` (điều kiện), `Columns2` (song song), `Send` và `CircleCheck` (chữ Bắt đầu, Đã duyệt), `ArrowRight` (Đã duyệt → Ghi sổ), `Ban` (không cho gửi), `Plus`, `Ellipsis`, `X`, `CircleAlert`, `FlaskConical` (thử), `Sparkles` (AI). Đỏ: `CircleX` (Bị từ chối, giả sử từ chối), `CornerUpLeft` (dải chọn bước nhận lại). Bản vẽ chép SVG từ `node_modules/lucide-react`.
- Bản 2.1: đỏ trên sơ đồ chỉ ở chữ "Từ chối →", đường từ chối đang vẽ, lỗi, và bước đang giả sử từ chối. Không đường đỏ nào hiện thường trực.
- Nguyên tắc 18: Điều kiện đổi theo kiểu trường ("Theo khoảng tiền", "Theo khoảng ngày", hoặc chỉ Tự đặt), không viết cứng "Tổng thanh toán"; bản vẽ có bốn loại khác nhau (Hoá đơn mua hàng, Đề nghị tạm ứng, Phiếu chi, Phiếu nhập kho).
- Nguyên tắc 19: không gợi ý nào trên trang luồng và bảng Luồng duyệt; Lượt chạy và Uỷ quyền mỗi trang tối đa một. Không ô số, không biểu đồ ở chỗ cấu hình.
- Chủ dự án 13/12: không số phiếu ở chỗ cấu hình (soát: `grep -n "phiếu" mock-v2/build.mjs` chỉ còn ở tên loại chứng từ).

## 14. Cần điều phối quyết

1. **Trang luồng là trang con đầy đủ, không phải ngăn kéo, và ẩn menu Cài đặt bên trái** (còn thanh biểu tượng và đường dẫn quay lại). Sơ đồ nhánh cần cả bề ngang: ở 1440, sơ đồ mẫu 3 nhánh có Song song rộng chừng 1100px; bảng cấu hình 360px chỉ mở khi chọn một nút (bản 2). Ngược thói quen "chi tiết mở bằng ngăn kéo" của app và là một đổi nhỏ ở khung (`client/layouts/`), nên cần điều phối chấp nhận. Mã trang quyền cũ giữ nguyên (xem `giu-lai.md`).
2. **Một luồng mỗi loại.** Bỏ "nhiều luồng có thứ tự" và `flowOrder`; tắt từng trường hợp thành "Tạm tắt" một nhánh. Dữ liệu cũ chuyển không đổi kết quả (4b).
3. **Bỏ "nhóm trong cấp"** thành Song song. Kết quả như cũ; khác duy nhất: hai nhóm cũ giờ là hai bước có tên riêng trên Hộp thư.
4. **"Không cho gửi"** là khả năng mới chủ dự án yêu cầu; bản 2 đặt nó bằng "Đi hết nhánh thì" của một nhánh chưa có bước. "Duyệt xong luôn" đặt được ở cuối mọi nhánh Điều kiện.
5. **Gửi cho người xem (CC)**: bộ duyệt không có khả năng tương đương nên menu không có. Nếu muốn, ghép được từ chia sẻ xem (`viewerUsers`) và hàng thông báo; cần quyết và thiết kế riêng.
6. **Song song chỉ có "xong hết mới đi tiếp".** "Một nhánh xong là đủ" không có trong mô hình cũ, không thêm.
7. **Nhóm điều kiện HOẶC** trong một nhánh: chưa thêm (làm được bằng hai nhánh). DingTalk có; thêm sau nếu người dùng cần.
8. **Thay hẳn một người** là thao tác mới ghép từ sửa luồng và chuyển việc; cần hai quyền `approvalFlows` và `delegations`.
9. **Định nghĩa Kẹt** (6.6) và ngưỡng 3 lần trung bình, tối thiểu 3 ngày.
10. **Tên tab "Lượt chạy"** thay "Lịch sử chạy" (vì tab giờ mặc định là việc đang chờ, không phải lịch sử).
11. **Gói nội bộ `approval-graph`** dùng chung server và trình duyệt.
12. **Đợt 1 và 2 phát hành cùng nhau**: không có lúc nào màn cũ chạy trên dữ liệu đã chuyển.

### Quyết định của điều phối (2026-12-13, bản vẽ đã duyệt)

Duyệt cả 12 mục như đề xuất, với các ghi chú sau:

1. **Trang con đầy đủ.** Trang luồng là chỗ làm việc trên sơ đồ, không phải chi tiết một bản ghi, nên luật "chi tiết mở bằng ngăn kéo" không áp ở đây. Đổi ở `client/layouts/` phải có chú thích lý do và ghi vào `.agents/rules/shell.md`.
2. Một luồng cho mỗi loại chứng từ.
3. Bỏ "nhóm trong cấp", thay bằng Song song.
4. "Không cho gửi" chỉ đặt ở đầu nhánh.
5. **Gửi người xem (CC): không làm trong các đợt này.** Sẽ quyết riêng khi chủ dự án cần.
6. Song song chỉ có kiểu "xong hết mới đi tiếp".
7. Nhóm điều kiện HOẶC: để sau.
8. Thay hẳn một người: cần đủ cả hai quyền.
9. Định nghĩa "Kẹt": như mục 6.6.
10. Đổi tên tab thành "Lượt chạy".
11. Gói nội bộ theo `.agents/rules/workspace.md`.
12. Đợt 1 và đợt 2 phát hành cùng nhau.

Sửa thêm khi dựng (từ ảnh 05, 07 và 10 ở khổ 1440):

- Nút bước rộng tối thiểu 240px, để tên vai trò như "Trưởng đơn vị của người lập" nằm trên một dòng ở 1440.
- Đầu nhánh rộng theo nhãn, không cắt chữ (bản 2: nhãn là chữ một dòng trên cạnh, nhánh rộng theo nhãn).
- "Tả bằng lời trả sơ đồ" dùng plugin Agents sẵn có (`.agents/rules/agents.md`). Nếu Agents chưa chạy được thì ẩn lối này, không làm dở.

### Bản 2 (13/12): cần điều phối quyết

Các quyết định trên vẫn đứng. Bản 2 đổi hoặc thêm:

1. **Gộp "Chia theo trường" và "Rẽ nhánh" thành một loại "Điều kiện"** (3.1). Mất kiểu chia riêng cho trường lựa chọn (mỗi giá trị chạm để chuyển nhánh) và có/không: giờ đặt bằng câu điều kiện. Kết quả chọn đường không đổi; migration 4b không bị ảnh hưởng vì chỉ sinh kiểu `rules`.
2. **"Kết thúc sớm" thành lựa chọn "Đi hết nhánh thì" của nhánh Điều kiện** (không đặt được giữa nhánh, không đặt trong nhánh Song song). Bản 1 cho "Duyệt luôn" ở bất cứ đâu; bản 2 chỉ ở cuối nhánh Điều kiện. Chưa thấy việc nào cần hơn.
3. **Bỏ mọi số 30 ngày khỏi chỗ cấu hình**, cả server (`impact`, `valueCounts`, số trong `suggestions`, W6, W8). `stepStats` chỉ còn nuôi định nghĩa Kẹt.
4. **AI tự đặt đề xuất lên sơ đồ khi người dùng chưa sửa tay sau câu hỏi** (5b.4). Hướng dẫn của plugin (`docs/ai-forms.md`) nói áp đề xuất vào bản nháp chỉ sau một cú bấm xác nhận; ở đây cú bấm xác nhận là "Lưu luồng", còn đặt lên sơ đồ là việc hoàn tác được ("Bỏ đề xuất", "Bỏ thay đổi") và chủ dự án muốn thấy ngay trên sơ đồ. Nếu điều phối muốn theo đúng chữ hướng dẫn: thêm nút "Đặt lên sơ đồ" vào thẻ, việc 1 và 2 tốn thêm 1 cú (thành 4).
5. **Công cụ AI theo quyền của người chat** (5b.3); `approval_flow_propose` cần cả `approvalFlows` và `erp.assistant` `use`. Không có công cụ lưu.
6. **API mới `GET /approvals/admin/lockedApprovers`** cho gợi ý "người bị khoá còn trong luồng" ở tab Uỷ quyền (rút việc 3 xuống 3 cú). Bỏ thì việc 3 là 4 cú như bản 1.
7. **Trang luồng không có gợi ý đầu trang nào** (bản 1 có gợi ý kẹt). Chuyện kẹt chỉ ở Lượt chạy.

### Quyết định của điều phối cho bản 2 (2026-12-13)

Bản vẽ ở `storage/ui-workflow/vong-3/luong-duyet-ux/mock-v2/`. Đây là bản dựng theo. Thư mục `mock/` là bản 1, chỉ giữ lại để so.

1. **Gộp thành một loại "Điều kiện": đồng ý.** Trường lựa chọn và trường có hoặc không đặt bằng câu điều kiện.
2. **"Duyệt xong luôn" chỉ đặt ở cuối nhánh của Điều kiện: đồng ý.**
3. **Đề xuất của AI đặt thẳng lên sơ đồ, không thêm cú bấm xác nhận.** Lý do: đặt lên sơ đồ chưa ghi gì vào dữ liệu. Cú xác nhận thật là "Lưu luồng"; nút "Bỏ đề xuất" và "Bỏ thay đổi" luôn có.
4. **Thêm API `lockedApprovers`: đồng ý.** Chỉ đọc. Quyền như Uỷ quyền.
5. **Đợt 2b (AI) đặt giữa đợt 2 và đợt 3: đồng ý.**
   - Chạy thử thật bằng dịch vụ model đã cài trong System settings › AI.
   - Không tự tạo hay dán API key.
   - Chưa có dịch vụ model nào chạy được thì báo lại, và ẩn lối AI như ảnh 19.

### Bản 2.1 (13/12): duyệt và từ chối trên sơ đồ

Chủ dự án hỏi "duyệt, từ chối đâu", rồi nói rõ: "ở chỗ nào từ chối thì sẽ trả về đâu". Bản vẽ sửa trên `mock-v2/`: 06, 08, 09, 13, 14, 17 và mọi màn có sơ đồ (thẻ có thêm dòng), thêm 26–29. Mục 5.4b, 5.6, 3.1, R15, 6.3.

**Mô hình, cần báo đợt 1 đang dựng:**

1. `StepNode.returnTo` thêm giá trị `'step'`, kèm trường mới `returnStep?: string` (id bước đích). Giá trị cũ `submitter`, `previous`, `choose`, `end` và `resubmit` giữ nguyên, vẫn bắt buộc ở mỗi bước. Không thêm cách từ chối cấp luồng: chủ dự án muốn mỗi bước tự nói, mặc định chỉ là giá trị điền sẵn khi tạo bước (chép từ bước trên).
2. `checkFlow` thêm R15 `returnTarget` (lỗi): `returnStep` phải là bước mà mọi đường tới bước từ chối đều đi qua.
3. `routeOf` lúc gửi dịch `returnStep` thành chỉ số bước trong lượt chạy; bước đích bị bỏ qua thì lùi về bước tổ tiên đã qua gần nhất, không còn thì về người lập. Bộ chạy (`rejectLevel`) chỉ cần nhận đích là một chỉ số cố định, như nhánh `choose` đang làm.
4. `resolve` nhận `rejectAt`, trả `rejected`.
5. Migration 4b không đổi: luồng cũ không có `'step'`; mỗi cấp chép `returnTo`, `resubmit` của nó như đã định.

**Cần điều phối quyết:**

1. **Thẻ nới từ 240 lên 264px** để "Từ chối → Người lập, gửi lại: từ đầu" không cắt ở 1440. Sơ đồ mẫu 4 cột rộng thêm chừng 100px; mở bảng cấu hình thì cần thu phóng hoặc kéo nhiều hơn một chút. Nếu muốn giữ 240 thì chữ phải ngắn lại ("Người lập, lại từ đầu").
2. **"Người lập rút lại" không vẽ trên sơ đồ.** Đây không phải kết cục của luồng: chứng từ về Nháp, và chỉ rút được khi chưa ai quyết. Mọi luồng đều như nhau, không đặt được, nên vẽ lên chỉ thêm chữ. Ghi ở trang chứng từ như hôm nay.
3. **"Bị từ chối" chỉ là nơi tới của bước đặt "Kết thúc".** Từ chối trả về người lập thì đường đi lên chữ "Người lập gửi duyệt" ở đỉnh, vì đó là chỗ chứng từ thật sự quay về. Nếu luồng không bước nào đặt "Kết thúc", chữ "Bị từ chối" vẫn ở đáy để hai kết cục luôn thấy được, nhưng không đường nào tới.
4. **Thêm "Áp cách này cho mọi bước"** trong menu từ chối: lối tắt đổi cả luồng một lần, hoàn tác được.

### Quyết định của điều phối cho bản 2.1 (2026-12-13)

1. **Thẻ rộng 264px: đồng ý.** Không rút chữ.
2. **"Người lập rút lại" không vẽ lên sơ đồ: đồng ý.**
3. **"Bị từ chối" luôn hiện ở đáy sơ đồ**, kể cả khi không bước nào đặt "Kết thúc". Chủ dự án hỏi "duyệt, từ chối đâu", nên hai kết cục luôn phải thấy được.
4. **Khi dựng, sửa ảnh 28:** đường đỏ không đi sát mép thẻ. Giữ khoảng cách tối thiểu 12px với mọi thẻ.

### Đợt 4 (14/12): tab Trạng thái và Nhật ký, cần điều phối quyết

Thiết kế ở 5.10, bản vẽ `mock-v4/30–46`.

1. **Đ4-1. Việc tự làm chỉ đọc.** Mô hình hôm nay không cho tắt hay đổi một việc làm tiếp (`process.followUps` nằm trong mã của loại), nên tab chỉ cho xem. Cho tắt từng việc là một khả năng mới của bộ máy quy trình (khai báo việc nào được tắt, lưu theo phiên bản như tham số), không làm trong đợt 4 nếu không có lệnh.
2. **Đ4-2. Dữ liệu minh hoạ ở bản vẽ 30, 31, 34, 37, 43.** Hôm nay chưa loại nào khai báo `execution` hay `parameters` (chỉ có việc tự làm ở Phiếu kết chuyển cuối kỳ và hai loại ghi lại sổ). Thiết kế dựng từ khai báo nên đúng cho mọi loại; nhưng khi dựng, chỉ kiểm được với dữ liệu thật ở loại không tham số (32, 33). Đề nghị: khai báo thử một tham số ở một loại trong test máy chủ để kiểm cột tham số, không thêm tham số giả vào loại thật.
3. **Đ4-3. Không có nút khôi phục bản cũ** (lý do ở 5.10). Nếu muốn có, phương án an toàn là "Mở bản này để sửa" trên một bản schema 2: đặt bản cũ làm bản đang sửa của tab Luồng duyệt, chưa lưu, thanh lưu ghi "Lấy lại Bản 5. Chứng từ đã gửi vẫn đi luồng cũ." và lưu ra bản mới (Bản 8), không ghi đè gì. Lượt đang chạy giữ ảnh chụp riêng (6.5) nên không lượt nào bị đổi.
4. **Đ4-4. Bản schema 1 không vẽ sơ đồ, không so.** Bản 1–3 của các loại có từ trước là luồng theo cấp; khung phải hiện danh sách cấp. Vẽ chúng thành sơ đồ cần một bản chạy được của phép chuyển mục 4b (migration phải tự đủ, không dùng chung mã), tức là hai bản mã cùng việc. Đề nghị giữ danh sách cấp.
5. **Đ4-5. Quyền của tab Nhật ký.** Đề nghị theo cách quyết định B của Tổ chức: tab theo quyền `settings:process` `read` (đã đọc được các bản luồng), route `…/log` chỉ trả dòng của loại này; mở "Chi tiết thao tác" vẫn cần quyền đọc nhật ký chung. Nếu điều phối muốn tab theo quyền nhật ký chung như luật gốc, người chỉ có `read` sẽ không thấy tab và không xem được bản cũ, điều hôm nay họ làm được.

### Quyết định của điều phối cho đợt 4 (2026-12-14, bản vẽ `mock-v4/30–46` đã duyệt)

1. Đ4-1: đồng ý, việc tự làm chỉ đọc.
2. Đ4-2: đồng ý, khai báo thử tham số trong test máy chủ; không thêm tham số giả vào loại thật.
3. Đ4-3: không có nút khôi phục trong đợt 4.
4. Đ4-4: đồng ý, bản schema 1 hiện danh sách cấp.
5. Đ4-5: đồng ý, tab theo `settings:process` `read`; "Chi tiết thao tác" vẫn cần quyền đọc nhật ký chung.
