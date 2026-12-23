# Làm lại cột phụ của trang bản ghi — 2026-11-25

> **Phạm vi (chủ dự án 2026-12-22):** tệp này đúng cho bản đủ và màn kế toán. Dự án đóng `fullEntry` vẽ màn nhập và màn xem của Bán hàng, Mua hàng, Kho, Tài sản, Sản xuất theo [`.agents/rules/short-form.md`](../../.agents/rules/short-form.md). Bình luận, Nhật ký và việc không có thẻ Tệp đính kèm áp cho mọi bản ghi của cả hai bản: [`.agents/rules/record-page.md`](../../.agents/rules/record-page.md).

Trạng thái: **đã dựng (2026-11-25), chờ kiểm trên trình duyệt**. Chủ dự án đã duyệt bỏ tên/loại/nhãn
trạng thái khỏi cột và bề rộng cột (320px, 288px khi trang 768–960px). Bình luận là một tab của bản ghi, không nằm ở cột phụ.

Lệch so với bản thiết kế bên dưới, và vì sao:

- Avatar người phụ trách ở dòng Thuộc tính là 24px, không phải 20px: `PersonAvatar` chỉ có các cỡ 24/32/40/48.
- Dòng tóm tắt của khối gập khi đóng luôn nêu người phụ trách (hai mục đầu của `summary` rồi "Người phụ trách: …"), không
  chỉ "nếu còn chỗ": danh mục đơn giản (Đơn vị tính) không khai báo con số nào, và chủ dự án thấy người phụ trách bị giấu
  trong khối gập thu gọn.
- Khối Thuộc tính tự quyết định hiện hay không theo `blocks` (`owner`) nên danh mục đơn giản (`blocks=['owner']`) vẫn có
  hàng Người phụ trách ở cột phụ; `owner` không còn nằm trong danh sách `BLOCKS` của các khối phụ.
- Nút "Đổi" trong hộp đổi người phụ trách bị tắt khi chọn đúng người đang phụ trách; ô chọn không còn loại người đang phụ
  trách ra (server đưa họ lên đầu gợi ý khi chưa gõ).
- Hộp "Đổi người phụ trách" (`ownerOptions`): khi chưa gõ gì, server đặt người đang phụ trách rồi chính người xem (mỗi
  người chỉ khi đủ điều kiện làm chủ) lên đầu danh sách, sau đó mới tới các tên đầu thư mục; gõ rồi thì là tìm kiếm thường.

Chưa kiểm trên trình duyệt (phiên khác kiểm): mọi kích thước và trạng thái ở mục "States to open" của components.md.

Chủ dự án chê (2026-11-25): "cái bên phải thiết kế xấu quá, tạo cảm giác ui/ux rất khó chịu, tôi cần làm lại ui/ux".
"Bên phải" là cột phụ của trang bản ghi dùng chung ([record-page.md](record-page.md), mục "Cột phải"), hiện trong ngăn
(drawer) mở từ danh sách, lúc đó gồm khối Tóm tắt, Người phụ trách, Tệp đính kèm và Bình luận. Code ở
`client/components/record-page/record-side.tsx`, `record-comments.tsx`, `record-page.tsx`.

Ảnh hiện trạng, ảnh tham khảo và mock nằm trong `storage/ui-workflow/record-side-redesign/` (không vào git):
`current/` (KH00001 ở 1440 thường và phóng to, 1024, 768, 390), `refs/`, `mock.html`, `mock-1440.png`, `mock-390.png`.

## Mẫu tham khảo (đã mở thật ngày 2026-11-25)

Chỉ tính trang mở được. Jira Cloud (`jira.atlassian.com`) đòi đăng nhập nên không tính; Linear, Attio, HubSpot cũng
cần tài khoản nên không mở.

| Mẫu                                                   | Ảnh trong `refs/`                                                              | Lấy                                                                                                                                                                                                   | Tránh                                                                                                                                                      |
| ----------------------------------------------------- | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ERPNext, form Khách hàng (cổng 8090)                  | `erpnext-customer-1440.png`, `-bottom-`, `-390`                                | Cột phụ 277px; mỗi mục (Chỉ định, Tập tin đính kèm, Thẻ, Chia sẻ) là **một dòng**: icon, nhãn, nút "+" ở cuối dòng; rỗng thì không vẽ gì thêm. Ô bình luận lúc nghỉ chỉ là một dòng có avatar.        | Bình luận nằm dưới form (chủ dự án đã chốt bình luận ở cột phụ). Dòng "Người tạo/Người sửa" (đã bỏ, có tab Nhật ký). Trên điện thoại cột phụ biến mất hẳn. |
| GitHub issue (`facebook/react#11347`)                 | `github-issue-1440.png`, `github-comment-hover-1440.png`                       | Mỗi mục cột phụ: tiêu đề nhỏ đậm, giá trị ngay dưới, rỗng là một dòng chữ mờ ("No one assigned"); các mục cách nhau bằng một đường mảnh; mọi mục cùng một nhịp.                                       | Nút "⋯" của mỗi bình luận luôn hiện; bình luận đóng khung từng cái (nặng ở cột hẹp).                                                                       |
| GitLab work item (`gitlab-org/gitlab#1`)              | `gitlab-issue-1440.png`, `-390`                                                | Tiêu đề mục 14px đậm, giá trị "None" mờ một dòng; nhịp đều; trên điện thoại các mục xuống dưới nội dung.                                                                                              | Quá nhiều mục rỗng xếp dài; tiêu đề to hơn giá trị làm cột ồn.                                                                                             |
| Jira Server (`issues.apache.org/jira/browse/KAFKA-1`) | `jira-apache-1440.png`                                                         | Nhóm "People", "Dates" dạng **nhãn bên trái, giá trị bên phải** trên một dòng: đọc nhanh, tiết kiệm chiều cao.                                                                                        | Nhãn có dấu hai chấm, cột nhãn quá rộng; giao diện cũ, nhiều chữ xanh.                                                                                     |
| Odoo CRM, chatter (demo công khai)                    | `odoo-contact-1920.png`, `odoo-message-hover-1440.png`, `odoo-contact-390.png` | Cột trao đổi bên phải của một bản ghi ERP: ô soạn **thu gọn** thành nút cho tới khi bấm; hành động của một tin (biểu cảm, ⋮) **chỉ hiện khi rê chuột**; tệp đính kèm là một icon có số đếm ở đầu cột. | Bong bóng tin nhắn tô màu lớn; ba nút "Send message / Log note / Activity" ngang nhau (nặng); trên điện thoại chatter nằm tít dưới.                        |

Rút ra: (1) một kiểu tiêu đề và một nhịp cho mọi khối; (2) giá trị ngắn đi theo dòng "nhãn: giá trị"; (3) rỗng là một
dòng chữ mờ; (4) ô bình luận thu gọn khi nghỉ; (5) hành động của từng mục chỉ hiện khi cần.

## Lỗi hiện trạng

Đo ở KH00001, drawer 1440 (cột 280px, cao 788px, nội dung 984px nên cột tự cuộn):

1. **Tóm tắt lặp lại header.** Khối đầu nhắc lại tên "Công ty TNHH Thương mại An Phát" và loại "Khách hàng", ngay dưới
   header dính đang hiện đúng hai thứ đó. Tốn 194px.
2. **Người phụ trách mất nhãn khi cuộn.** Cột cuộn riêng nên tiêu đề khối trôi mất, chỉ còn dòng "A Super Admin" trơ
   trọi (ảnh chủ dự án). Khối riêng cho một giá trị tốn 84px.
3. **"Tệp đính kèm" hai lần.** Khối vẽ tiêu đề (mờ, 500), rồi `RecordAttachments` vẽ tiêu đề của chính nó (đậm, 600)
   kèm nút "+".
4. **Trạng thái rỗng của tệp quá to.** `EmptyState` với ô icon 48px, tiêu đề, hai dòng mô tả, cao 288px cho một câu
   "chưa có tệp".
5. **Ô bình luận nặng.** Lúc nghỉ đã là khung hai dòng có nút Gửi xám bên trong; trên điện thoại còn thêm dòng "Ctrl+Enter
   để gửi…", vô nghĩa với màn chạm.
6. **Thùng rác luôn hiện** ở mỗi bình luận của mình, thành một cột icon đỏ nhạt chạy dọc.
7. **Bình luận được dẫn tới bị đóng khung xanh bo tròn** (`ring-2 ring-primary/30 -mx-2`), lạc tông với mọi thứ khác và
   tràn ra ngoài mép cột (ảnh chủ dự án: khung bị cắt bên phải).
8. **Gợi ý @ đè xuống dưới** ô soạn, nằm trong vùng cuộn của cột nên bị mép màn hình cắt (1440: chỉ thấy hai tên).
9. **Cả cột cuộn như một dải dài:** cuộn tới bình luận thì mất Tóm tắt và Người phụ trách.
10. **Tiêu đề khối không đồng đều:** khối thường `text-sm font-medium` mờ, tệp `font-semibold` đen, bình luận ở cột hẹp
    `text-base font-semibold`, tóm tắt `text-base` — bốn kiểu trong một cột.
11. **Avatar lệch cỡ:** người phụ trách 24px, bình luận 32px, gợi ý @ 24px.
12. **Ở màn hẹp (768, 390) tệp nằm trong khối "Tóm tắt" gập:** đóng thì không thấy có tệp hay không; mở ra lại gặp tiêu
    đề hai lần và ô rỗng to.

## Bố cục mới

Mock: `storage/ui-workflow/record-side-redesign/mock-1440.png` (drawer và ba trạng thái khác của cột bên dưới) và
`mock-390.png`.

### Cột phụ khi trang rộng (từ 768px bề rộng của trang)

```text
┌──────────────────────────────┐
│ Hạn mức công nợ  50.000.000  │  ← Thuộc tính: không tiêu đề, dòng "nhãn  giá trị"
│ Số ngày được nợ  30 ngày     │
│ Người phụ trách  (A) Super…✎ │  ← cả dòng là nút "Đổi" khi được đổi
│ [🔗] [🖨]                     │  ← Thao tác nhanh (nếu loại có), hàng icon không tiêu đề
├──────────────────────────────┤
│ Tiến độ / Tiến trình duyệt / │  ← chứng từ: các khối như cũ, cùng một kiểu tiêu đề
│ Chứng từ liên quan           │
└──────────────────────────────┘
```

**Thứ tự khối** (không đổi so với record-page.md, chỉ gộp): Thuộc tính (số liệu của Tóm tắt + Người phụ trách) →
Thao tác nhanh → Tiến độ → Tiến trình duyệt → Chứng từ liên quan.

**Bỏ tên, loại, nhãn trạng thái và `badges` khỏi cột** (cả ở khối gập màn hẹp): header dính đã hiện đúng những thứ đó
và không bao giờ trôi. Xem quyết định 1.

**Khối (SideSection).** Một component duy nhất vẽ mọi khối:

- lề trong `px-4 py-3`; các khối cách nhau bằng đường mảnh `border-t` (đường bố cục, không phải viền một bên của thẻ);
  khối đầu không có đường;
- hàng tiêu đề `min-h-7`, cách nội dung `mb-1`; tiêu đề `text-xs font-semibold text-muted-foreground` (12px, 600,
  viết thường như câu, không in hoa vì dấu tiếng Việt); số đếm ngay sau, `text-xs font-normal text-muted-foreground
tabular-nums`, cách 8px, không dấu chấm giữa;
- nút hành động của khối ở cuối hàng: nút icon ghost `size='icon-sm'` (28px; 44px dưới ngón tay theo luật chung), có
  tooltip và `aria-label`;
- khối Thuộc tính không có tiêu đề.

**Thuộc tính (PropertyList).** Lưới `grid-cols-[7.5rem_minmax(0,1fr)] gap-x-3`; mỗi dòng `min-h-8`; nhãn `text-sm
text-muted-foreground`, giá trị `text-sm text-foreground tabular-nums`, căn trái, xuống dòng khi dài (không cắt `…`).
Dòng Người phụ trách: avatar 20px + tên. Khi người xem được đổi, phần giá trị là một nút cả dòng (`-mx-2 px-2
rounded-(--radius-control)`, nền `bg-hover` khi rê), icon bút `UserRoundPen` 14px mờ ở cuối, chỉ hiện khi rê/focus,
luôn hiện dưới ngón tay; `aria-label` "Đổi người phụ trách, hiện là Super Admin". Bấm mở đúng hộp thoại đổi người phụ
trách hiện có. Chưa có người: chữ mờ "Chưa có".

**Bình luận** là tab, bố cục ở [`.agents/rules/record-page.md`](../../.agents/rules/record-page.md). Hai điều sau giữ nguyên cho tab đó:

- Gợi ý @ mở trong lớp nổi (portal) neo vào ô soạn, rộng bằng ô soạn (tối thiểu 240px), mặc định mở xuống dưới với chuột
  và lên trên dưới ngón tay (bàn phím ảo chiếm phía dưới), tự lật khi không đủ chỗ, không bao giờ bị cột hay mép màn hình
  cắt. Tối đa 8 người, `max-h-64`, mỗi dòng 36px (44px dưới ngón tay), avatar 24px, dòng đang chọn `bg-accent`. Dòng mờ
  "Một số người khớp tên…" giữ như cũ. Con trỏ vẫn ở ô chữ (giữ `aria-activedescendant`).
- Bình luận được dẫn tới (`?comment=<id>`): cuộn tới, focus, và tô **nền `bg-accent` rộng hết khối** (`-mx-4 px-4`, không
  bo, không viền, không vòng), tắt dần về trong suốt sau 2,4 giây (`transition-colors duration-700`; giảm chuyển động thì
  tắt ngay không hiệu ứng).

**Cuộn.** Cột dính dưới header, `max-h` bằng phần còn lại của màn hình và tự cuộn khi dài.

**Bề rộng cột** (theo bề rộng của trang `@container/record`, không theo màn hình): 288px từ 48rem tới dưới 60rem, 320px
từ 60rem. Drawer mặc định ở 1440 (trang ~1022px) và ở 1024 (~965px) được 320px; phóng to cũng 320px. Xem quyết định 2.

### Màn hẹp (dưới 768px bề rộng của trang: drawer hẹp, 768, 390)

Thứ tự từ trên xuống: header → hàng tab → khối gập "Tóm tắt" → nội dung tab.

- Khối gập "Tóm tắt" giữ khung đủ bốn cạnh. Đóng: dòng "Tóm tắt" và dòng mờ hai số liệu đầu nối bằng "; " (người phụ
  trách là một mục khi có). Mở: Thuộc tính, Thao tác nhanh, Tiến độ, Tiến trình duyệt, Chứng từ liên quan. Không có
  tên và loại.
- 390: nút "⋮", "⋯" 44px; gợi ý @ mở lên trên; không dòng "Ctrl+Enter".

### Theo từng cỡ

| Cỡ                    | Bố cục                                                         |
| --------------------- | -------------------------------------------------------------- |
| 1440, drawer thường   | Cột phụ 320px bên phải form; cột tự cuộn khi dài.              |
| 1440, drawer phóng to | Như trên, form rộng hơn; cột vẫn 320px.                        |
| 1024 (cảm ứng)        | Cột 320px; mọi nút 44px; "⋯" và "⋮" luôn hiện; gợi ý @ mở lên. |
| 768 (cảm ứng)         | Trang dưới 768px nên không có cột: khối gập, form.             |
| 390                   | Như 768, một cột trường; xem `mock-390.png`.                   |

## Việc cho phiên code

Giữ mọi `data-slot` đang có mà test dùng (`record-side`, `record-block`, `record-comments`, `record-comment`,
`record-summary-fold`, `record-pending-work`); chỉ thêm slot mới.

1. **`client/components/record-page/side-section.tsx` (mới).**
   - `SideSection({ title?: string; count?: number; action?: ReactNode; placement?: 'side' | 'main'; className?;
children; 'aria-label'?: string; dataSlot?: string })` — vẽ `<section data-slot={dataSlot ?? 'record-block'}>`
     như mục "Khối"; `placement='main'` bỏ `px-4`, tiêu đề cỡ `text-sm text-foreground`. Không `title` thì không vẽ hàng
     tiêu đề, `aria-label` bắt buộc.
   - `SideSectionAction({ icon: LucideIcon; label: string; onClick; disabled?; busy? })` — nút icon ghost có tooltip.
   - `PropertyList({ children })` và `PropertyRow({ label: string; children })`.
   - `hoverReveal` (hằng chuỗi class): `opacity-0 group-hover/item:opacity-100 group-focus-within/item:opacity-100
has-[[aria-expanded=true]]:opacity-100 pointer-coarse:opacity-100` cho "⋯"/"⋮"/bút; dòng chứa đặt `group/item`.
2. **`record-side.tsx`.**
   - Xoá `Block`; mọi khối dùng `SideSection`.
   - `SummaryBlock` → `PropertiesSection`: `PropertyRow` cho từng mục `summary`, rồi `OwnerRow` khi `blocks` gồm `owner`
     (hoặc không khai báo). Không tên, không loại, không `StatusBadge`, không `badges`. Không có dòng nào thì không vẽ.
   - `OwnerBlock` → `OwnerRow`: như mục "Thuộc tính"; giữ nguyên `FormDialog`, `UserPicker`, `save()`.
   - `QuickActionsBlock`: `SideSection` không tiêu đề (`aria-label` "Thao tác nhanh").
   - `RecordSideColumn({ className, children })`: `max-h` và cuộn cả cột như mục "Cuộn". Bề rộng chuyển sang `record-page.tsx`.
   - `RecordSummaryFold`: bên trong là `PropertiesSection`, Thao tác nhanh, Tiến độ, Tiến trình duyệt, Chứng từ liên quan.
     Dòng tóm tắt khi đóng thêm "Người phụ trách: <tên>" nếu còn chỗ trong hai mục đầu.
3. **`record-page.tsx`.**
   - Lưới rộng: `grid-cols-[minmax(0,1fr)_18rem] @min-[60rem]/record:grid-cols-[minmax(0,1fr)_20rem]` thay `280px`.
4. **Locale** (`client/locales/vi-VN.ts`, `en-US.ts`, `zh-CN.ts`): các khoá ở trên; `recordPage.owner.changeNamed`
   "Đổi người phụ trách, hiện là {{name}}"; `recordPage.owner.none` dùng lại.
5. **Kiểm** (từng cái một, bọc `flock /tmp/erp2-heavy.lock`): test client của `record-page`,
   `settings-record-drawers`; Playwright mở KH00001 ở 1440 thường và phóng to, 1024, 768, 390, chụp các trạng thái ở
   danh sách "States to open" của `.agents/rules/components.md` (thêm: chỉ xem) và đặt cạnh mock để so.
6. Cập nhật [record-page.md](record-page.md) (mục "Cột phải" và "Màn hình hẹp") và `.agents/rules/record-page.md`
   (Client: `placement`, chiều cao cột) khi xong.

## Quyết định chủ dự án cần chốt

1. **Bỏ tên, loại và nhãn trạng thái khỏi "Tóm tắt" ở cột phụ.** record-page.md mục 1 ghi Tóm tắt có "tên và mã bản ghi,
   nhãn trạng thái", nhưng header dính đã hiện đúng những thứ đó. Đề xuất: bỏ, Tóm tắt chỉ còn số liệu và người phụ trách.
2. **Cột rộng 320px** (288px khi trang 768–960px) thay cho 280px đã chốt theo ERPNext. Đề xuất: đồng ý.
