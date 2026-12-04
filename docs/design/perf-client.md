# Hiệu năng giao diện và tải trang

Trạng thái: bản thiết kế của đợt hiệu năng ([perf-program.md](perf-program.md)), viết ngày 2026-11-23 theo code ở commit
`7143229`. Cùng ngày chủ dự án cho làm bậc 1: C1, C2, P1, Q1, S1 đã làm, có test và số đo trong vitest ở
[mục 7](#kết-quả-bậc-1-2026-11-23); phép đo trên bản build (jank-pages, Lighthouse, HAR) chưa chạy. Mảng này xử lý chỗ nghẽn 10 của
[architecture.md](architecture.md) mục 6, cộng phần còn thiếu ở mục 5: kích thước bundle, tải trang đầu, polling, cache
tài nguyên tĩnh.

Ràng buộc chung cho mọi đề xuất: chức năng và giao diện không đổi. Cùng bố cục, cùng tương tác (bấm dòng mở ngăn, Ctrl
hoặc Cmd + bấm và chuột giữa mở tab mới, nút quay lại đóng ngăn, ngăn chồng hộp thoại), cùng responsive ở 1440, 1024,
768 và 390 có cảm ứng. Không đổi quyền, nhật ký hay thứ tự thông báo. Chỗ nào đổi điều gì người dùng thấy được thì ghi
rõ và để chủ dự án quyết.

Mọi số đo giao diện hiện có đều lấy trên Vite dev (React bản phát triển), nên chỉ để so sánh tương đối; bản build nhanh
hơn nhiều và phải đo lại (mục 7). Chỗ nào ghi "hiểu biết chung, chưa kiểm" là chưa có nguồn hay phép thử xác nhận.

## Tóm tắt quyết định

| Mã  | Quyết định                                                                                                          | Bậc cần               |
| --- | ------------------------------------------------------------------------------------------------------------------- | --------------------- |
| C1  | Đã làm 2026-11-23. `DataTable` vẽ mỗi dòng bằng một component memo, các giá trị bố cục gom thành một object ổn định | 1 (làm ngay)          |
| C2  | Đã làm 2026-11-23. `useListData` giữ tham chiếu của dòng không đổi khi đọc lại (structural sharing)                 | 1                     |
| C3  | Link trong ô bảng không theo dõi địa chỉ (chỉ làm nếu đo bản build còn vượt ngân sách)                              | 1, có điều kiện       |
| C4  | Không ảo hoá dòng khi cỡ trang tối đa 100; chỉ ảo hoá khi một lần vẽ quá 200 dòng                                   | không cần ở bậc nào   |
| C5  | Không bật React Compiler chỉ vì bảng                                                                                | không                 |
| B1  | Đo bundle bằng `rollup-plugin-visualizer` và manifest của Vite, cộng Lighthouse trên bản build                      | 1 (đo trước mọi việc) |
| B2  | Nạp trước chunk của route khi người dùng sắp mở (rê hay focus menu, nhấn xuống một dòng)                            | 1                     |
| B3  | Tách vendor ổn định (React, router, TanStack, Base UI) thành chunk riêng, chỉ sau khi đo                            | 2                     |
| B4  | ELK chạy trong Web Worker thật thay cho bản bundled chạy trên luồng chính, khi đo thấy khựng                        | khi sơ đồ lớn         |
| P1  | Đã làm 2026-11-23. Lịch sử Excel ngừng hỏi lại khi tab ẩn                                                           | 1                     |
| P2  | Tiến độ Excel: task đang xếp hàng hỏi 5 s, đang chạy giữ 1 s                                                        | 2                     |
| P3  | Tiến độ Excel qua realtime (topic của người dùng, sự kiện mang snapshot có số phiên bản), giữ đọc đối chiếu 30 s    | 3                     |
| P4  | Việc nền 15 s, Hộp thư và chuông: giữ nguyên                                                                        | không                 |
| Q1  | Đã làm 2026-11-23. Trang bản ghi đọc bình luận và hoạt động song song với bundle                                    | 1                     |
| Q2  | Bundle của trang bản ghi chở luôn chi tiết task duyệt đang chờ                                                      | 1–2 (server)          |
| Q3  | Bundle chuyển sang React Query và được nạp trước cùng chunk khi nhấn xuống một dòng                                 | 2                     |
| Q4  | `useListData` dựng trên QueryClient để gộp request trùng, giữ hành vi "đọc mới khi mount"                           | 3                     |
| S1  | Đã làm 2026-11-23. Tệp không có hash trong `/assets` (logo, favicon, icon của push) bỏ cache 1 năm, còn 1 ngày      | 1                     |
| S2  | Caddy tự gửi `/main/assets/*` từ đĩa với tệp nén sẵn (zstd, br, gzip), Node không còn gửi tĩnh                      | 2–3                   |
| S3  | Nén JSON API: đã có `encode zstd gzip`; chỉ kiểm lại                                                                | 1 (kiểm)              |
| F1  | Font Inter: đo xem Windows có tải cả latin-ext; tự khai `@font-face` chỉ khi chủ dự án chấp nhận                    | 1, có điều kiện       |
| F2  | lucide-react giữ import theo tên; cấm `DynamicIcon` và import cả bộ `icons`                                         | luật                  |
| F3  | Service Worker không cache gì; giữ nguyên                                                                           | không                 |

## 1. DataTable vẽ lại cả bảng khi mở ngăn

### Vấn đề và bằng chứng

Mở một dòng ở Nhật ký làm 2.491 component vẽ lại ngoài ngăn, khối chặn dài nhất khoảng 120 ms trên Vite dev
([drawer.md](drawer.md), "Đã làm và chỗ lệch"; đo bằng `storage/ui-workflow/drawer/jank-pages.mjs`). Đọc code thấy chuỗi
nguyên nhân như sau.

1. Khi địa chỉ đổi sang `/audit/events/:eventId`, `PageRouteScope` tính `coveredNow` rồi hoãn nó bằng
   `useDeferredValue` (`client/routing/page-route-scope.tsx:69`). Nhịp sau, `useListLocation` trả `active: false`
   (`client/hooks/use-list-location.ts:31-38`) và `AuditEventsPage` vẽ lại. Lần vẽ này là cố ý: `useListData` cần
   `active` để hoãn đọc khi danh sách bị che (`client/hooks/use-list-data.ts:70-73,155`).
2. Trang truyền cho `DataTable` khoảng 15 prop mới ở mỗi lần vẽ: hàm viết thẳng (`getRowId`, `onRowClick`, `renderCard`,
   `toolbar`, `getColumnLabel`, `onSortingChange`, `onPaginationChange`), object mới (`paginationState`, `sortingState`,
   `pageBounds`, `conditions`) và phần tử JSX mới (`search`, `emptyState`, `noResultsState`)
   (`client/pages/settings/audit/events.tsx:429-492,747-862`). `columns` thì đã memo với các phụ thuộc ổn định
   (`events.tsx:518-690`; `useAuditLabels` trả object memo ở `labels.ts:142`), nên không phải nguyên nhân.
3. `DataTable` không memo, và quan trọng hơn, nó vẽ dòng ngay trong thân mình: `rows.map` tạo `TableRow`, mỗi ô gọi
   `flexRender` với `style={{…}}` mới, mỗi dòng có `onClick={() => onRowClick(row)}` mới
   (`client/components/data-table/data-table.tsx:1314-1366`). Không có ranh giới component nào giữa bảng và ô, nên mỗi
   lần `DataTable` vẽ là mọi component trong mọi ô vẽ theo: `ActorMark` (avatar, popover), `Stacked`, `RecordLink`,
   `ToneChipList`, `ActionName`, `ObjectName`, `ResultLabel`. 50 dòng nhân khoảng 8 cột nhân 5 đến 6 component cho ra
   cỡ 2.400, khớp với số đo.
4. `RecordLink` là `Link` của react-router (`client/components/record-link.tsx`). `Link` đọc `LocationContext` qua
   `useLinkClickHandler` và `useHref` → `useResolvedPath` → `useLocation`
   (`react-router@7.18.6/dist/development/chunk-YDNE64FV.mjs:5979,6104,10945`), nên nó vẽ lại ở mỗi lần địa chỉ đổi dù
   cha có memo hay không. Phần này không hoãn được: nó rơi vào cùng commit với ngăn. Đây là một phần của khối
   "React dev vẽ lại các `Link`" mà drawer.md ghi.
5. Đóng ngăn: `active` về `true`, `useListData` đọc lại danh sách (hành vi đã chốt: "returning activates a fresh read").
   Phản hồi là JSON mới nên mọi dòng là object mới, TanStack dựng lại row model và mọi ô vẽ lại một lần nữa, kể cả khi
   nội dung không đổi.

Các trang khác dùng `DataTable` (17 trang theo grep) có cùng cấu trúc, nên cùng bệnh, chỉ nhẹ hơn vì ô đơn giản hơn.

### Các cách làm

**Memo từng dòng.** `memo` cho phép React bỏ qua vẽ lại khi prop không đổi theo so sánh nông; object và hàm tạo mới
mỗi lần sẽ làm hỏng so sánh, nên phải giữ chúng ổn định bằng `useMemo`, `useCallback` hay đưa ra ngoài component
([react.dev: memo](https://react.dev/reference/react/memo),
[react.dev: useCallback](https://react.dev/reference/react/useCallback)). TanStack Table có ví dụ chính thức dùng
`React.memo` cho thân bảng để kéo cột không vẽ lại dòng
([TanStack: column resizing performant](https://tanstack.com/table/v8/docs/framework/react/examples/column-resizing-performant)).
Một bài đo bên ngoài (50.000 dòng) cho số 267 ms không memo so với 23 ms có memo; chỉ tham khảo
([performance-research.md](performance-research.md), mục Giao diện).

**Giữ tham chiếu khi đọc lại.** TanStack Query mặc định giữ nguyên tham chiếu của phần dữ liệu không đổi giữa hai lần
đọc (structural sharing), dùng `replaceEqualDeep`, có export sẵn
([TanStack Query: useQuery, structuralSharing](https://tanstack.com/query/latest/docs/framework/react/reference/functions/useQuery),
[TanStack Query: migrating to v5](https://tanstack.com/query/latest/docs/framework/react/guides/migrating-to-v5)).
Dòng giữ tham chiếu thì memo dòng bỏ qua được.

**Link không theo dõi địa chỉ.** React Router xác nhận component dùng `useLocation` vẽ lại ở mỗi lần điều hướng và
`memo` không chặn được vì đó là context
([react-router #10339](https://github.com/remix-run/react-router/issues/10339),
[#9640](https://github.com/remix-run/react-router/issues/9640)). Cách duy nhất là một thẻ `<a>` tự dựng href một lần và
điều hướng bằng `usePageNavigate` (đã ổn định) khi bấm trái không phím bổ trợ.

**React Compiler.** TanStack tự đo chỉ được khoảng 6% cho bảng
([TanStack Table: React Compiler](https://tanstack.com/table/latest/docs/framework/react/guide/react-compiler)), và
`DataTable` đã tự loại khỏi compiler vì instance của TanStack (`data-table.tsx:554-557`). App cũng chưa bật compiler
(`@nocobase/dev-config` chỉ dùng `react()` thường).

**Ảo hoá dòng.** TanStack Virtual chỉ vẽ dòng trong khung nhìn
([TanStack Table: Virtualization](https://tanstack.com/table/latest/docs/framework/react/guide/virtualization),
[ví dụ virtualized rows](https://tanstack.com/table/v8/docs/framework/react/examples/virtualized-rows)). Cái giá: dòng
cao thấp khác nhau phải đo từng dòng (dòng Nhật ký xuống hai dòng chữ), ví dụ chính thức ghi Firefox đo sai viền bảng,
tìm bằng Ctrl+F và in chỉ thấy dòng đang vẽ, đầu cột dính phải làm lại.

### Cách chọn

Chọn C1 + C2, giữ C3 làm bước sau nếu đo bản build còn vượt ngân sách, không chọn C4, C5.

**C1, trong `DataTable`.** Tách thân dòng thành `DataTableRow = memo(...)` nhận đúng những gì nó vẽ:

- `cells`: `row.getVisibleCells()`. TanStack memo mảng này theo cột, thứ tự và ẩn hiện, nên cột đổi thì mảng đổi; dữ
  liệu không đổi thì giữ nguyên. (Đọc từ cách TanStack v8 memo `getVisibleCells` và `getAllCells`; phải xác nhận bằng
  test đếm lần vẽ ở mục đo trước khi dựa vào.)
- `layout`: một object `useMemo` gom những gì hôm nay là hàm tính lại mỗi lần vẽ (`widthOf`, `pinnedOf`, `pinnedStyle`,
  `fillerBefore`, `firstDataColumn`, tập `declared`, có hay không cột thao tác). Kéo cột thì `layout` đổi và mọi dòng vẽ
  lại, đúng như hôm nay.
- `selected`: `row.getIsSelected()` dạng boolean.
- `onRowClick`: một hàm ổn định trong `DataTable` đọc hàm mới nhất của host qua ref cập nhật trong `useLayoutEffect`,
  đúng mẫu mà `PageSearchProvider` và `PageRouteScope` đã dùng. Hàm chỉ được gọi trong sự kiện, nên đọc bản mới nhất là
  đúng nghĩa.

Thẻ phone/tablet (`DataTableCard`, `data-table.tsx:1413`) cũng memo như vậy, nhưng `renderCard` được gọi trong lúc vẽ
nên không được giấu sau ref: thẻ phải so sánh theo tham chiếu của `renderCard`, và host phải bọc nó bằng `useCallback`
với đủ phụ thuộc (ở Nhật ký là `placeOf`, `labels`, `unitTone`, `scopedToModule`, `pageSearch`). Nếu giấu sau ref thì
khi `pageSearch` đổi, link trong thẻ sẽ giữ địa chỉ cũ. Luật này ghi vào JSDoc của `renderCard` và vào
[.agents/rules/components.md](../../.agents/rules/components.md) khi làm.

Host không phải sửa nhiều: `DataTable` vẫn vẽ lại khi host vẽ lại (đầu bảng, chân bảng, thanh công cụ, rẻ), chỉ dòng
được bỏ qua. Hai điều host phải giữ: `columns` memo với phụ thuộc ổn định (Nhật ký đã có), và `data` giữ tham chiếu khi
không đổi (C2 lo).

**C2, trong `useListData`.** Khi một lần đọc trả về, `setResult` gộp dữ liệu mới vào dữ liệu cũ cùng path bằng
`replaceEqualDeep` của `@tanstack/react-query` (đã là dependency). Dòng nào giống hệt giữ object cũ, mảng giữ nguyên
nếu không dòng nào đổi. Chi phí là một lần so sâu trên JSON 20 đến 100 dòng, dưới một mili giây (hiểu biết chung, đo ở
mục 7). Đóng ngăn khi không ai sửa gì thì không dòng nào vẽ lại; dòng vừa sửa trong ngăn thì chỉ dòng đó vẽ lại.

**C3, chỉ khi cần.** Sau C1, phần còn vẽ lại lúc mở ngăn là 50 `Link` trong cột người thực hiện cộng các `Link` ở khung
app. Nếu bản build với CPU chậm ×4 còn khối chặn trên 50 ms thì thay `RecordLink` trong ô bảng bằng thẻ `<a>` ổn định:
href dựng một lần từ basename (`UNSAFE_NavigationContext` của react-router hay `runtime.basename`, cả hai không đổi theo
địa chỉ), bấm trái không phím bổ trợ thì `preventDefault` và gọi `usePageNavigate`; Ctrl, Cmd, Shift, chuột giữa và
`target` khác để trình duyệt tự làm như thẻ `<a>` thường. Đây là chép lại `shouldProcessLinkClick` của react-router, nên
phải có test cho cả bốn cách bấm, và phải xem lại mỗi lần nâng react-router.

**C4, không ảo hoá.** Cỡ trang tối đa là 100 ở mọi danh sách (`AUDIT_PAGE_SIZES`
`client/pages/settings/audit/model.ts:312`, `PAGE_SIZES` ở `document-list.tsx:113`, `excel/history.tsx:18`,
`search/type-results.tsx:23`). Memo đưa chi phí vẽ lại về số dòng thật sự đổi; lần vẽ đầu 100 dòng là việc ảo hoá
không đáng đổi lấy các cái giá kể trên. Ngưỡng xét lại: một màn hình vẽ hơn 200 dòng trong một lần (danh sách không chia
trang, cuộn vô hạn), hoặc đo bản build thấy lần vẽ đầu trang 100 dòng chặn quá 100 ms ở CPU ×4.

### Đã làm (2026-11-23)

`DataTableRow` và `DataTableCard` trong `client/components/data-table/data-table.tsx` là `memo` với hàm so sánh riêng.
Khác bản thiết kế một chỗ: không so `cells`, vì TanStack dựng lại mọi `Row` (và mảng ô của nó) mỗi khi mảng `data` đổi,
nên chỉ một dòng đổi cũng làm mọi dòng vẽ lại. Dòng so bằng `row.id`, `row.original` (C2 giữ tham chiếu), `row.index`,
mảng cột đang hiện (`table.getVisibleLeafColumns()`, đổi khi định nghĩa cột, thứ tự hay ẩn hiện đổi) và `selected`;
cộng `layout` và `onRowClick`. `layout` là object thuần dựng mỗi lần vẽ rồi giữ theo nội dung (khoá JSON), nên không có
danh sách phụ thuộc nào để bỏ sót. Thẻ phone so thêm tham chiếu `renderCard`; Nhật ký đã bọc nó bằng `useCallback`
(`client/pages/settings/audit/events.tsx`). Luật cho host ghi ở JSDoc `renderCard` và
[components.md](../../.agents/rules/components.md).

C2: `useListData` gộp kết quả đọc vào dữ liệu đang hiện bằng `replaceEqualDeep` của `@tanstack/react-query`
(`client/hooks/use-list-data.ts`), cho mọi khoảng 51 chỗ gọi. Đã rà các chỗ suy state từ `data` (`useLocalCopy` ở
cài đặt thông báo): không chỗ nào cần tham chiếu mới khi nội dung giống hệt.

Một khác biệt người dùng có thể thấy: đọc lại mà các dòng giống hệt thì dòng đang chọn được giữ, trước đây mọi lần đọc
lại đều bỏ chọn. Luật "trang mới hay truy vấn mới thì bỏ chọn" vẫn đúng (khác trang, khác lọc, dữ liệu đổi thì vẫn bỏ
chọn), và sau một thao tác hàng loạt bảng vẫn tự bỏ chọn như cũ; chỉ lần đọc nền không đổi gì (polling, thông báo thay
đổi của bản ghi khác) không còn xoá lựa chọn.

### Vì sao chức năng không đổi

Memo và structural sharing chỉ quyết định React có gọi lại hàm vẽ hay không; đầu ra của mỗi dòng vẫn là hàm của cùng
dữ liệu, cột và bố cục. Chọn dòng, chọn theo dải bằng Shift, kéo đổi cột, ghim cột, ẩn hiện cột đều đi qua `cells`,
`layout` hay `selected` nên vẫn vẽ lại đúng lúc. Dữ liệu đọc lại khi đóng ngăn vẫn được đọc; chỉ khác là dòng giống hệt
không vẽ lại. Không đổi quyền, request hay nhật ký nào.

### Ngân sách, đo lại, rủi ro

Ngân sách (đề xuất, chốt sau lần đo bản build đầu tiên): mở hoặc đóng ngăn ở Nhật ký 50 dòng, bản build, Chromium CPU
×4, khối chặn dài nhất do danh sách gây ra dưới 50 ms (mốc long task của
[web.dev: Optimize long tasks](https://web.dev/articles/optimize-long-tasks)); INP dưới 200 ms
([web.dev: Optimize INP](https://web.dev/articles/optimize-inp)); không component dòng hay ô nào vẽ lại ngoài `Link`.
Đóng ngăn khi không có gì đổi: 0 dòng vẽ lại.

Đo bằng script sẵn có `storage/ui-workflow/drawer/jank-pages.mjs` (đếm lần vẽ ngoài ngăn qua hook DevTools, long task
qua `PerformanceObserver`, `CPU=4`), chạy trên `pnpm build && pnpm start` thay cho dev. Thêm test
`tests/client/data-table-row-memo.test.tsx`: dựng `DataTable` 50 dòng với React `<Profiler>`, đổi một prop host không
liên quan rồi kiểm số lần vẽ của ô bằng 0; đổi bề rộng một cột thì mọi dòng vẽ lại; chọn một dòng thì chỉ dòng đó; đọc
lại dữ liệu giống hệt thì 0.

Rủi ro chính là dòng không vẽ lại khi lẽ ra phải vẽ (memo bỏ sót một phụ thuộc), thấy dưới dạng ô hiện giá trị cũ. Test
trên và luật `renderCard` chặn phần lớn. Lùi lại: bỏ `memo` ở `DataTableRow` (một dòng), hành vi về như hôm nay.

## 2. Bundle và tải trang đầu

### Hiện trạng đọc từ code

Cấu hình build đến từ `@nocobase/dev-config` (`node_modules/@nocobase/dev-config/dist/vite/app.js`): plugin `react()` và
Tailwind, `outDir: dist/client`, `base: './'`, tên chunk `assets/[name]-[hash].js`, locale gom vào `assets/locales/`.
`vite.config.ts:32` chỉ đổi `base` sang `CDN_BASE_URL` khi build. Không có `manualChunks`, không có công cụ phân tích
bundle. Vite là bản 6 (`package.json`).

Mọi trang khai `componentLoader: () => import(...)` (`client/routes.ts`, các `routes.ts` con), nên Rollup tự chia mỗi
trang thành chunk riêng; `ClientRoute` gọi loader khi route khớp (`client/routing/client-route.tsx:81`). Không có chỗ
nào nạp trước chunk của route. Phần nạp ngay lúc đầu: `client/index.tsx`, khung app (`client/layouts/`, có command
palette dùng `cmdk`), và client của 14 plugin trong `client/plugins.ts`.

Thư viện nặng, kiểm bằng grep import trong `client/` và `dist/client` của các plugin đã đăng ký:

- `elkjs` chỉ nạp động (`client/components/flow-layout.ts:95`), nhưng là `elk.bundled.js` 1,59 MB chưa nén và chạy layout
  trên luồng chính.
- `@xyflow/react` và CSS của nó (`flow-diagram.tsx:61`) nằm trong trang sơ đồ tổ chức và quy trình, đều lazy.
- `@silurus/ooxml` nạp động khi xem trước tệp Office (`office-open-xml-preview.tsx:180-198`).
- `react-markdown` import tĩnh trong `file-preview-content.tsx`; chưa rõ chunk nào kéo nó vào.
- `echarts`, `@tiptap/*`, `dayjs`, `exceljs`, `dingtalk-jsapi`, `ai` có trong `devDependencies` nhưng không file client
  nào import; `ai` và `react-markdown` chỉ có ở client của plugin agents và knowledge, hai plugin không đăng ký ở
  `client/plugins.ts`. Vậy chúng không vào bundle, trừ khi visualizer cho thấy khác.
- `exceljs` chỉ ở server.
- `react-day-picker/locale` nạp ba locale date-fns (`client/lib/day-format.ts:3`), nhỏ.
- `lucide-react` 0.487 có `sideEffects: false`, bản ESM, 171 file import theo tên; không có `DynamicIcon` hay import cả bộ
  `icons`. Tài liệu Lucide xác nhận import theo tên chỉ đưa icon được dùng vào bundle
  ([Lucide React](https://lucide.dev/guide/packages/lucide-react)).

Chưa có số nào về kích thước bundle hay thời gian tải trang đầu (architecture.md mục 5, "Chưa đo").

### Cách đo (B1)

Đo trước, chia chunk sau. Cần ba thứ:

1. **Bản đồ module.** `rollup-plugin-visualizer` với `gzipSize: true`, `brotliSize: true`, `template: 'treemap'` cho
   người xem và một lần `template: 'raw-data'` ra JSON để so giữa hai commit; đặt plugin cuối mảng `plugins`
   ([npm: rollup-plugin-visualizer](https://www.npmjs.com/rollup-plugin-visualizer)). Lưu ý tài liệu ghi bật
   `sourcemap` thì không tính cỡ nén. Plugin chỉ nạp khi có biến môi trường `ANALYZE=1` để build thường không đổi.
2. **Đường tải trang đầu.** `build.manifest: true` cho `dist/client/.vite/manifest.json`; từ đó tính tổng JS và CSS mà
   `index.html` kéo vào (entry cộng các `modulepreload` Vite chèn) và chunk của mỗi route
   ([Vite: Backend integration](https://vite.dev/guide/backend-integration),
   [Vite: Build options](https://vite.dev/config/build-options)). Một script nhỏ
   `scripts/measure-bundle.mjs` đọc manifest, nén từng tệp bằng zlib (gzip, brotli) và in bảng: đường đầu, Home, Nhật
   ký, Hộp thư, trang bản ghi, sơ đồ tổ chức.
3. **Thời gian thật.** Lighthouse (bản desktop và mobile) trên `pnpm start`, ba lần mỗi trang lấy trung vị, cho LCP,
   TBT, tổng byte; sau đó giữ làm kiểm tra định kỳ bằng Lighthouse CI với budget theo tài nguyên
   ([Lighthouse CI: configuration](https://github.com/GoogleChrome/lighthouse-ci/blob/main/docs/configuration.md)).
   Trang cần đăng nhập nên dùng cookie phiên của một tài khoản thử.

Ngân sách đề xuất (giả định, chốt sau lần đo đầu): JS trên đường tải trang đầu tới Home dưới 350 KB nén gzip; mỗi chunk
route dưới 150 KB nén, trừ ELK, React Flow và ooxml ghi riêng; LCP dưới 2,5 s và TBT dưới 200 ms trên Lighthouse
desktop; lần mở thứ hai (cache ấm) không tải lại tài nguyên tĩnh nào ngoài `index.html`. Vite tự cảnh báo chunk quá
500 KB chưa nén (`build.chunkSizeWarningLimit`).

### Chia chunk và nạp trước

**B2, nạp trước theo ý định (bậc 1).** Gọi `componentLoader` của route sớm hơn lúc route khớp: khi rê chuột hay focus vào
mục menu bên trái và mục module (`client/layouts/components/navigation-menu.tsx`, `module-rail.tsx`), và khi nhấn xuống
(`pointerdown`) một dòng có ngăn. `import()` được trình duyệt và Vite nhớ, nên gọi hai lần chỉ tải một lần; với import
động, Vite tự nạp trước các chunk phụ thuộc lúc gọi. Thêm một hàm `preloadRoute(name)` trong `client/routing/` tra cây
route đã đăng ký. Không nạp trước tất cả lúc rảnh: người dùng thường chỉ mở vài module, nạp hết là phí băng thông trên
điện thoại. Hành vi không đổi: route vẫn kiểm `authz` lúc khớp (`client-route.tsx:50-99`), nạp trước chỉ tải mã, không
hiện gì; người không có quyền tải được mã của trang cũng như hôm nay họ có thể gọi thẳng URL của chunk (mã client không
phải bí mật).

**B3, tách vendor ổn định (bậc 2, sau đo).** Tài nguyên có hash được cache một năm (mục 5), nên mỗi lần deploy chỉ chunk
đổi mới phải tải lại. Nếu visualizer cho thấy React, react-dom, react-router, TanStack và Base UI nằm chung chunk với
mã app hay lặp ở nhiều chunk, thì `build.rollupOptions.output.manualChunks` gom chúng vào một chunk `vendor` ít đổi.
Không làm trước khi đo: Rollup thường đã chia tốt, và `manualChunks` gom sai làm đường tải đầu nặng thêm. Ghi chú nâng
cấp: Vite bản dùng Rolldown đánh dấu `manualChunks` là cũ và thay bằng `advancedChunks`
([Vite: Rolldown](https://v7.vite.dev/guide/rolldown)), nên khi nâng Vite phải viết lại khối này; `chunkFileNames` của
dev-config không bị ảnh hưởng vì `mergeConfig` gộp hai khoá khác nhau.

**B4, ELK trong Web Worker (khi sơ đồ lớn).** `elkjs` có sẵn `elk-worker.min.js` và `new ELK({ workerUrl })` chạy layout
trong worker thật; bản `elk.bundled.js` hiện dùng chạy cùng luồng chính. Kích thước tải như nhau, nhưng parse và layout
rời luồng chính. Làm khi đo sơ đồ tổ chức hay quy trình có trên khoảng 200 nút thấy khối chặn quá 50 ms; dưới mức đó
không đáng thêm một đường nạp worker qua Vite (`?worker&url`). Đầu ra layout không đổi vì cùng thuật toán, cùng tham số.

**Locale.** Dev-config đặt locale của mỗi gói vào `assets/locales/`. Chưa kiểm client nạp mọi ngôn ngữ hay chỉ ngôn ngữ
đang dùng; visualizer và tab Network trả lời. Nếu nạp cả ba thì đó là việc của khung i18n, ghi vào Còn mở.

Rủi ro và lùi lại: nạp trước sai route chỉ tốn băng thông, bỏ bằng cách xoá lời gọi. `manualChunks` sai thì xoá khối đó.

## 3. Polling

### Hiện trạng

| Chỗ                    | Nhịp                                                                                                      | Dừng khi tab ẩn                | Nguồn                                                                                                             |
| ---------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Tiến độ một task Excel | 1 s khi task `queued`, `running` hay `undoing`                                                            | có (mặc định React Query)      | `client/components/excel/model.ts:127-141`                                                                        |
| Lịch sử Excel          | 2 s khi danh sách có task đang chạy; mỗi lần đọc cả trang và đếm tổng                                     | không                          | `client/pages/excel/history.tsx:50-52,229-235`                                                                    |
| Việc nền (quản trị)    | 15 s                                                                                                      | có (tự kiểm `visibilityState`) | `client/pages/settings/background-jobs/index.tsx:303-308`, `model.ts:98`                                          |
| Hộp thư, chuông        | không hỏi theo giờ: đọc lại khi có sự kiện realtime, khi nối lại, khi cửa sổ được focus; gộp trong 100 ms | có                             | `app-plugin-notification-in-app/dist/client/inbox/use-inbox.js:133-177`, `app-client/dist/realtime-refresh.js:82` |

React Query mặc định dừng `refetchInterval` khi tab mất focus trừ khi bật `refetchIntervalInBackground`
([TanStack Query: Polling](https://tanstack.com/query/latest/docs/framework/react/guides/polling)). Đề bài ghi Hộp thư và
chuông hỏi mỗi 15 s; đọc code thì không phải: 15 s và 30 s ở đó là `staleTime`
(`client/pages/approval/inbox-registry.tsx:42`, `client/extensions/nocobase-inbox/source.ts:115`), không phải nhịp hỏi.

Server ghi tiến độ của task Excel mỗi 700 ms (`server/excel/service.ts:73,888-911`), mỗi tiến trình chạy một task một
lúc (architecture.md mục 6, chỗ 4), nên phần lớn thời gian chờ của người dùng là xếp hàng: nhập 5.000 chứng từ mất 59 s
thì người sau chờ cả phút với trạng thái `queued` không đổi, và vẫn hỏi mỗi giây.

### Bậc 3 tốn bao nhiêu

Giả định cho phép tính (đổi số thì tính lại): giờ cao điểm 5% người đang mở màn hình theo dõi một task (50 người ở bậc
3), mỗi task tính cả xếp hàng mất khoảng 60 s; 20 người để trang Lịch sử Excel mở trong lúc có task chạy; 10 quản trị
viên mở trang Việc nền.

- Tiến độ task: 50 req/s, tức 180.000 request mỗi giờ cao điểm, phần lớn trả về đúng dữ liệu lần trước.
- Lịch sử Excel: 10 req/s, mỗi request là một câu danh sách cộng một câu đếm; tab ẩn vẫn hỏi.
- Việc nền: dưới 1 req/s. Không đáng làm gì.
- Hộp thư: theo sự kiện. Một thông báo 10.000 người, 1.000 người đang online, mỗi người đọc lại số chưa đọc và danh sách
  (2 đến 3 request); Delivery chạy khoảng 55 lần mỗi giây mỗi tiến trình nên các lần đọc lại tự rải ra, cỡ 15 req/s
  trong vài phút. Lần focus cửa sổ cũng đọc lại: 1.000 người mỗi người chuyển cửa sổ một lần mỗi phút là khoảng 17 req/s.

Để so: `/api/users` 20 dòng đo được 127 req/s với 10 request đồng thời trên một tiến trình (architecture.md mục 5). Riêng
polling Excel ở bậc 3 đã ngốn khoảng một nửa sức của một tiến trình. Ở bậc 1 (50 người, 2 đến 3 người theo dõi task)
con số là vài request mỗi giây, không đáng đổi gì ngoài P1.

### Cách chọn

**P1 (bậc 1).** `useRefreshWhile` ở Lịch sử Excel bỏ qua lần hỏi khi `document.visibilityState !== 'visible'` và đọc lại
một lần khi tab hiện lại, như trang Việc nền đã làm. Người đang nhìn trang thấy y như cũ.

**P2 (bậc 2).** `refetchInterval` của `useExcelTask` theo trạng thái: `queued` 5 s, `running` và `undoing` 1 s. Lúc xếp
hàng không có gì đổi ngoài thứ tự; người dùng thấy chữ "Đang chờ" chậm nhất 5 s sau khi task bắt đầu chạy mới chuyển
sang thanh tiến độ. Đây là thay đổi người dùng thấy được (trễ tối đa 4 s), nên cần chủ dự án đồng ý; nếu không đồng ý,
nhảy thẳng tới P3.

**P3 (bậc 3).** Tiến độ Excel qua `@nocobase/realtime`, theo Skill realtime của app: sự kiện chỉ là gợi ý, snapshot thật
vẫn là `GET /api/excel/tasks/:id`, và với tiến độ thay thế được thì dùng snapshot đầy đủ có số phiên bản
([.agents/skills/nocobase-realtime/references/scenarios.md](../../.agents/skills/nocobase-realtime/references/scenarios.md)).

- Server: provider Excel khai một topic người dùng (người nhận là chủ task, suy ra từ kết nối đã đăng nhập, không phải
  từ tham số trình duyệt gửi). Sau mỗi lần `patch` tiến độ đã commit (`service.ts:902`), sau khi đổi trạng thái và khi
  xong, phát `{ id, revision, status, processed, total, … }` đúng hình dạng phản hồi của `GET excel/tasks/:id`. Phát lỗi
  thì chỉ ghi log, không làm hỏng task.
- Client: `useExcelTask` vẫn dùng React Query; thêm đăng ký topic qua client realtime của host, sự kiện có `revision`
  mới hơn thì `setQueryData`, không gửi request; khi topic `onReady` (lần đầu và mỗi lần nối lại) thì đọc snapshot một
  lần. Lịch sử Excel đọc lại danh sách (gộp 100 ms bằng `createRealtimeRefresh`) khi có sự kiện đổi trạng thái của một
  task nằm trên trang.
- Lưới an toàn: giữ đọc đối chiếu 30 s khi task còn chạy, vì tiến trình chết làm task được chạy lại sau khoảng 77 s
  (architecture.md mục 3) và Pub/Sub của Redis không phát lại tin đã mất (redis-plugins.md). Skill yêu cầu đúng điều
  này: chỉ bỏ poll khi đã có đường hồi phục cho tin mất.

Kết quả ở bậc 3: tiến độ task từ 50 req/s xuống khoảng 50 người × 1/30 ≈ 1,7 req/s cộng một lần đọc mỗi lần nối lại;
Lịch sử Excel xuống mức theo sự kiện. Realtime đã có broker Redis phát chéo tiến trình, nên chạy được khi nhiều tiến
trình ([redis-plugins.md](redis-plugins.md) mục Realtime). Thêm tải cho server realtime: khoảng 1,4 sự kiện mỗi giây
mỗi task đang chạy, tối đa số task đang chạy bằng số tiến trình, không đáng kể.

**Đã làm P1 (2026-11-23).** `useRefreshWhile` ở `client/pages/excel/history.tsx` tắt hẳn bộ hẹn giờ khi tab ẩn (không
chỉ bỏ qua lượt hỏi), khi tab hiện lại thì đọc ngay một lần rồi chạy lại nhịp 2 s; vẫn chỉ chạy khi trang có task đang
chạy. Test `tests/client/excel-history-polling.test.tsx`.

**P4.** Việc nền giữ 15 s (trang quản trị, ít người, đã dừng khi ẩn). Hộp thư và chuông giữ nguyên: đọc lại khi focus là
hành vi của plugin `app-plugin-notification-in-app` 2.0.0-beta.6, đổi phải vá plugin, và phép tính trên cho thấy chưa
cần. Đo lại ở mục 7.

Vì sao chức năng không đổi: P1 chỉ bỏ những lần hỏi không ai nhìn; P3 hiện cùng dữ liệu, sớm hơn (theo nhịp 700 ms của
server thay vì nhịp 1 s của client), quyền giữ nguyên vì topic chỉ phát cho chủ task và snapshot vẫn qua route có
`auth.required()` và `authz` (`server/routes/excel.ts:275`). Thông báo Inbox khi xuất xong (task trên 1.000 dòng) không
đụng tới. Rủi ro của P3: sự kiện mất khi Redis gián đoạn, tiến độ đứng yên tối đa 30 s rồi đối chiếu kéo về; lùi lại
bằng cách đặt lại `refetchInterval` 1 s, phần phát sự kiện ở server để nguyên vô hại.

## 4. Dữ liệu phía client: React Query, `useListData`, waterfall

### Hiện trạng

App có hai đường đọc. React Query chỉ dùng ở Hộp thư, Excel và phân việc
(`client/extensions/nocobase-inbox/`, `client/components/excel/model.ts`, `client/components/assignment/model.ts`,
`client/pages/approval/inbox-model.ts`). Mặc định của QueryClient do `@nocobase/app-client` dựng là
`refetchOnWindowFocus: false`, `placeholderData: keepPreviousData` (`app-client/dist/query-client.js`); `staleTime` mặc
định 0 của TanStack, riêng Hộp thư 15–30 s và loại Excel 60 s. TanStack gộp các request trùng đang bay cùng lúc theo
query key ([TanStack Query: Important defaults](https://tanstack.com/query/v5/docs/framework/react/guides/important-defaults)).

Phần còn lại, khoảng 51 chỗ gọi trong 36 file (người điều phối đếm lại ngày 2026-11-23; bản đầu ghi 154), đọc qua hook riêng `useListData` (`client/hooks/use-list-data.ts`): mỗi component một state, không
cache giữa hai lần mount, không gộp request trùng giữa hai component cùng path, không structural sharing. Nó có những
thứ React Query không có sẵn: hoãn đọc khi bị che (`active`), nhận kết quả xác nhận qua `announceDataChange` và
`scopes`, `merge` lạc quan.

Request khi mở ngăn: danh sách phía sau không đọc lại (bị che thì hoãn), ngăn đọc dữ liệu của nó; đóng ngăn thì danh
sách đọc lại một lần. Không thấy request trùng trong luồng này khi đọc code; phải kiểm bằng HAR ở mục 7.

Waterfall ở trang bản ghi (cũng là ngăn của chứng từ và danh mục, [drawer.md](drawer.md)):

1. Tải chunk JS của route (không nạp trước, mục 2).
2. Mount `RecordPage`, gửi `GET …/records/:id/page` (`client/components/record-page/record-page.tsx:410`).
3. Chỉ khi bundle về mới mount `LoadedRecordPage` (`record-page.tsx:442`); lúc đó mới gửi bình luận và hoạt động
   (`record-page.tsx:1028,1034`, qua `usePagedFeed`) và, nếu có task duyệt, chi tiết task (`record-page.tsx:561`).

Ba nấc nối tiếp, trong khi bình luận và hoạt động chỉ cần `type` và `id`.

### Cách chọn

Nguồn: TanStack mô tả cách làm phẳng waterfall bằng cách bắt đầu query anh em sớm ở component cha, và nạp trước ở tầng
router mà không chờ kết quả cho dữ liệu không thiết yếu
([TanStack Query: Request waterfalls](https://tanstack.com/query/latest/docs/framework/react/guides/request-waterfalls),
[Prefetching & Router Integration](https://tanstack.com/query/latest/docs/framework/react/guides/prefetching)).

**Q1 (bậc 1, chỉ client).** Kéo hai lần đọc đầu của bình luận và hoạt động lên `RecordPage`, gửi cùng lúc với bundle, rồi
truyền kết quả xuống. Hai nấc thành một. Cách làm: tách phần "trang đầu" của `usePagedFeed` thành hook gọi được từ
`RecordPage`, giữ phần "tải thêm" ở dưới. Người dùng thấy cùng nội dung, sớm hơn; quyền không đổi vì cùng endpoint.

**Đã làm Q1 (2026-11-23).** `useFeedFirstPage` (`client/components/record-page/use-paged-feed.ts`) đọc trang đầu;
`RecordPage` gọi nó cho bình luận và hoạt động ngay sau bundle, trong cùng component, nên ba request rời cùng một commit;
`usePagedFeed` nhận kết quả đó và giữ phần "tải thêm", `refreshKey` vẫn đọc lại hoạt động sau khi lưu. Cái giá: trang
đầu của hai feed về thì `RecordPage` và `LoadedRecordPage` vẽ lại thêm (trước chỉ hai khối feed vẽ lại). Test thêm ở
`tests/client/record-page.test.tsx`.

**Q2 (bậc 1–2, server).** Bundle chở luôn chi tiết task duyệt mà người xem đang phải xử lý (hôm nay chỉ có
`approval.taskId`). Luật của trang bản ghi đã nói "extend the bundle on the server instead"
([.agents/rules/record-page.md](../../.agents/rules/record-page.md)). Phần đọc task đi qua cùng service duyệt và cùng
kiểm quyền như `GET` task hôm nay; nếu người xem không có task thì trường rỗng như cũ. Cần mảng database xem số câu thêm
vào bundle ([perf-database.md](perf-database.md)).

**Q3 (bậc 2).** Đưa bundle vào React Query (key `['record-page', type, id]`, `staleTime` 0, structural sharing mặc
định) và nạp trước bằng `queryClient.prefetchQuery` cùng chunk (B2) khi nhấn xuống một dòng hay rê lên nút ‹ ›. Từ
`pointerdown` tới `click` thường là vài chục đến trăm mili giây (hiểu biết chung, chưa kiểm), đủ để request đi trước khi
ngăn mount. Phải giữ hành vi của `useListData` ở trang bản ghi: kết quả xác nhận qua `announceDataChange` vẫn thay dữ
liệu ngay (dùng `setQueryData`), lỗi 404 vẫn hiện trang lỗi. Ctrl + bấm mở tab mới: request nạp trước là thừa nhưng vô
hại (một `GET` có quyền).

**Q4 (bậc 3).** Viết lại phần trong của `useListData` trên QueryClient, giữ nguyên API (`active`, `scopes`, `merge`,
`keepPreviousData`, `reload`, `replaceData`). Mục tiêu duy nhất là gộp request trùng đang bay và structural sharing cho
cả khoảng 51 chỗ gọi. Để giữ hành vi "mỗi lần mount đọc mới", đặt `staleTime: 0` và `refetchOnMount: 'always'`, nên không có cache
cũ nào hiện ra thay cho dữ liệu mới. `active: false` thành `enabled: false` cộng giữ dữ liệu cũ; `announceDataChange` với
kết quả chính xác thành `setQueryData`, không có thì `invalidateQueries`. Làm sau C2 (C2 đã cho structural sharing) và chỉ
khi HAR ở bậc 3 cho thấy request trùng đáng kể; nếu không, không đáng rủi ro viết lại một hook mà khoảng 51 chỗ gọi dựa vào.

Không đặt `staleTime` dài cho dữ liệu nghiệp vụ: danh sách và bản ghi phải phản ánh thay đổi của người khác khi mở lại,
và quyền có thể đổi giữa hai lần mở.

Rủi ro và lùi lại: Q1 lùi bằng cách trả hook về chỗ cũ; Q3 lùi bằng cách bỏ `prefetchQuery` (vẫn đúng, chỉ chậm như
cũ); Q4 là thay đổi lớn nhất, làm sau cờ cấu hình nội bộ để bật tắt theo từng trang khi thử.

## 5. Cache và nén tài nguyên tĩnh

### Hiện trạng đọc từ code và cấu hình

Ở bản chạy thật, Node gửi mọi thứ. `registerSpaRoutes` (`@nocobase/app-server/dist/spa/routes.js`) gửi tệp dưới
`<base>/assets/*` với `Cache-Control: public, max-age=31536000, immutable` (`spa/static-assets.js:14`), kèm
`Last-Modified`, không ETag và không xử lý `If-Modified-Since`; mọi đường khác dưới base path trả `index.html` với
`Cache-Control: no-cache` (`spa/serve-index.js:7`), chèn cấu hình lúc chạy vào HTML ở mỗi request
(`spa/runtime-html.js`). Đúng với khuyến nghị: tệp có hash cache dài, HTML luôn hỏi lại
([web.dev: HTTP cache](https://web.dev/articles/http-cache),
[web.dev: Love your cache](https://web.dev/articles/love-your-cache)).

Caddy (`/etc/caddy/sites/erpc.superbai.io.caddy`) có `encode zstd gzip` cho cả site rồi chuyển mọi request về
`127.0.0.1:13100`; tệp đính kèm đã được Caddy tự gửi qua X-Accel-Redirect
([.agents/rules/files.md](../../.agents/rules/files.md)). Máy này đang chạy `pnpm dev`, nên Vite gửi tài nguyên, không
phải đường của bản build.

Ba chỗ chưa ổn:

1. **Tệp không hash nằm dưới `/assets`.** `public/assets/` (favicon, `logo*.png`, `icon-192.png`, `icon-512.png`,
   `badge-96.png`, `apple-touch-icon.png`) được Vite chép nguyên tên vào `dist/client/assets/`, nên cũng nhận
   `immutable` một năm. Đổi logo hay icon của web push thì trình duyệt đã từng tải sẽ giữ bản cũ tới một năm.
2. **Nén lại mỗi lần.** `encode` của Caddy nén khi gửi, mỗi request một lần, cho từng chunk JS. Với cache một năm thì
   chỉ lần đầu của mỗi người mỗi bản deploy, nhưng sau một lần deploy ở bậc 3 là 1.000 người tải lại cùng lúc.
3. **Node gửi tĩnh.** Mỗi chunk là một stream trên event loop của tiến trình app, tranh với request API ngay lúc deploy
   (lúc mọi người tải lại).

`CDN_BASE_URL` ([.agents/rules/build-and-deploy.md](../../.agents/rules/build-and-deploy.md)) đổi `base` của build sang
CDN; khi dùng CDN thì CDN gánh mục 2 và 3, chỉ còn `index.html` ở server. Base path `/main` không nằm trong build
(`base: './'`), server viết lại các URL `./` trong `index.html` theo mount path lúc chạy, nên Caddy phải khớp đường theo
mount path đang cấu hình.

### Cách chọn

**S1 (bậc 1).** Cho các tệp không hash dưới `/main/assets/` một cache ngắn, ghi đè header của Node ở Caddy. Tên chunk của
Vite có hash 8 ký tự (`[name]-[hash]`), nên tách được bằng tên tệp; cách chắc nhất là liệt kê tệp của `public/assets`:

```caddyfile
@public_assets path /main/assets/favicon.ico /main/assets/favicon.svg /main/assets/apple-touch-icon.png /main/assets/badge-96.png /main/assets/icon-192.png /main/assets/icon-512.png /main/assets/logo.png /main/assets/logo-dark.png /main/assets/logo-mark.png /main/assets/logo-mark-dark.png
handle @public_assets {
	reverse_proxy 127.0.0.1:13100 {
		header_down Cache-Control "public, max-age=86400"
	}
}
```

Một ngày là mức đề xuất: đổi logo thì sau tối đa một ngày mọi người thấy. Cách bền hơn là đặt tên có phiên bản cho các
tệp này trong `scripts/make-app-icons.mjs` và sửa `index.html`, manifest theo; nhưng web push gửi đường icon cố định nên
phải sửa cả chỗ đó, để sau. Cú pháp phải thử trên một Caddy riêng như files.md đã làm
([Caddy: header](https://caddyserver.com/docs/caddyfile/directives/header),
[Caddy: reverse_proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)).

**Đã làm S1 (2026-11-23), ở Node thay vì Caddy.** `server/spa/public-asset-cache.ts` là một HTTP middleware chỉ gắn vào
`<base>/assets/*`: sau khi `registerSpaRoutes` trả lời, nếu tên tệp nằm trong `PUBLIC_ASSET_FILES` (đúng danh sách của
`public/assets/`, cộng `manifest.json` vừa chuyển vào đó) và header là `immutable` của bản build thì đổi thành
`public, max-age=86400`. Chunk có hash, `index.html` và header của Vite dev giữ nguyên. Lý do không sửa Caddy: header
đi cùng code, có test (`tests/server/public-asset-cache.test.ts`, test này cũng hỏng nếu thêm tệp vào `public/assets`
mà quên danh sách), đúng sau bất kỳ proxy nào, và không phải sửa cấu hình máy đang chạy. `registerSpaRoutes` không có
tuỳ chọn cache theo tệp nên phải sửa header trên đường ra; ghi chú ở `server/app.ts` và
[build-and-deploy.md](../../.agents/rules/build-and-deploy.md). Khi dùng `CDN_BASE_URL` thì CDN gửi các tệp này và
luật cache của CDN áp dụng. Khối Caddy ở trên không cần nữa.

**S2 (bậc 2–3).** Caddy tự gửi tài nguyên có hash từ `dist/client/assets` với tệp nén sẵn, Node chỉ còn là đường dự
phòng:

```caddyfile
@hashed path_regexp hashed ^/main/assets/.+-[A-Za-z0-9_-]{8}\.(js|css|woff2|wasm)$
handle @hashed {
	uri strip_prefix /main
	root * /srv/erp2/app/dist/client
	header Cache-Control "public, max-age=31536000, immutable"
	file_server {
		precompressed zstd br gzip
	}
}
```

`file_server precompressed` tìm tệp kèm `.zst`, `.br`, `.gz` theo `Accept-Encoding`, không có thì gửi tệp gốc
([Caddy: file_server](https://caddyserver.com/docs/caddyfile/directives/file_server)); `encode` bỏ qua phản hồi đã có
`Content-Encoding` ([Caddy: encode](https://caddyserver.com/docs/caddyfile/directives/encode)). Tệp nén sẵn do một bước
sau build sinh ra (`scripts/precompress.mjs` dùng `zlib` của Node: brotli mức 11, gzip mức 9, zstd có trong `zlib` của
Node 24), không thêm plugin Vite. Hai điều kiện triển khai: thư mục `dist/client` phải đọc được bởi người dùng `caddy`
(dưới `/root` thì không, như đã gặp với ổ tệp ở files.md), và đường `root` trỏ đúng bản đang chạy, đổi theo mỗi lần
deploy (dùng symlink `current`). Khi nhiều máy app thì mỗi máy một Caddy hoặc dùng `CDN_BASE_URL`.

**S3 (bậc 1, chỉ kiểm).** JSON API đã được nén vì `encode zstd gzip` đặt ở mức site, áp cả phản hồi của
`reverse_proxy`. Cần kiểm trên tên miền: một danh sách 50 dòng trả `Content-Encoding: zstd` khi trình duyệt gửi
`Accept-Encoding: zstd`; phản hồi tệp (xlsx đã là zip) không bị nén lại; endpoint stream (tải tệp qua Node) vẫn chạy.
Không thêm cache HTTP cho API: dữ liệu theo quyền từng người.

Vì sao chức năng không đổi: cùng byte, cùng URL; chỉ đổi ai gửi và header cache của vài tệp ảnh. Rủi ro: S2 trỏ sai
thư mục thì chunk mới 404 sau deploy; vì thế giữ Node làm dự phòng (khối `handle` khác vẫn proxy), và kiểm bằng
`curl -I` sau mỗi lần deploy. Lùi lại: xoá khối `handle`.

## 6. Font, icon, ảnh, Service Worker

**Font.** `client/styles.css:6` import `@fontsource-variable/inter`, gồm 7 `@font-face` có `unicode-range`
(`font-display: swap`), tệp đi qua Vite nên có hash và cache một năm. Chồng font (`client/theme/themes/default.css:12`)
đặt `-apple-system` và `SF Pro` trước Inter, nên máy Apple không tải Inter; Windows và Android tải. Với chữ Việt, các ký
tự như `đ` (U+0111), `ơ` (U+01A1), `ư` (U+01B0) nằm trong cả dải của tệp `vietnamese` (10 KB) lẫn `latin-ext` (85 KB),
cộng `latin` (48 KB). Trình duyệt tải mọi tệp có dải chứa ký tự trên trang (web.dev:
[unicode-range](https://web.dev/articles/reduce-webfont-size)), nên có thể một trang tiếng Việt tải cả ba, khoảng
143 KB; chưa kiểm trên trình duyệt thật.

F1: đo trên Windows (Chromium, tab Network) xem `latin-ext` có tải không. Nếu có, phương án là tự khai hai
`@font-face` cho `latin` và `vietnamese` trỏ vào tệp của gói, bỏ import cả gói. Cái giá người dùng thấy được: chữ ngoài
hai dải đó (tên riêng có `ł`, `ş`…) hiện bằng font dự phòng `Segoe UI`, khác nét. Đây là đổi giao diện, chủ dự án quyết.
Không đề xuất `preload` font: preload bỏ qua `unicode-range` nên dễ tải thừa
([web.dev: Best practices for fonts](https://web.dev/articles/font-best-practices)).

**Icon (F2).** Giữ import theo tên từ `lucide-react` như hôm nay. Ghi vào
[.agents/rules/components.md](../../.agents/rules/components.md) khi làm: không dùng `DynamicIcon` của
`lucide-react/dynamic`, không import đối tượng `icons`, vì cả hai kéo toàn bộ bộ icon vào bundle
([Lucide React](https://lucide.dev/guide/packages/lucide-react)).

**Ảnh.** `public/assets/logo-mark.png` và `logo-mark-dark.png` 74–75 KB, `logo*.png` 30 KB, so với `favicon.svg`
1,5 KB. Chưa kiểm chúng hiện ở đâu và cỡ hiển thị bao nhiêu; nếu là logo ở thanh bên hay trang đăng nhập thì một bản
SVG hay PNG đúng cỡ hiển thị (×2 cho màn hình dày) sẽ nhỏ hơn nhiều. Ghi vào mục đo, không đề xuất trước khi thấy.
Avatar và tệp đính kèm đi qua `sendStoredFile` với `private, no-cache` và ETag theo phiên bản (files.md): mỗi lần hiển
thị lại là một request 304 có kiểm quyền. Giữ, vì đó là kiểm quyền; trong một phiên trình duyệt phần lớn trúng bộ nhớ.

**Service Worker (F3).** Worker của web push không có fetch handler, ghi rõ "this worker owns notifications, never
offline page caching" (`app-plugin-notification-web-push/dist/server/worker.js:14`), đăng ký với
`updateViaCache: 'none'` (`dist/client/browser.js:25-27`). Nó không cache gì và không chặn request nào. Thêm cache
offline là chức năng mới, ngoài phạm vi.

## 7. Đo: script, dữ liệu, máy

Không chạy gì trong đợt này (máy 8 GB dùng chung). Khi người điều phối giao đo, chạy lần lượt, giữ khoá
`flock /tmp/erp2-heavy.lock`, tắt Chromium sau mỗi lần.

**Máy và bản:** máy dev hiện tại, `pnpm build` rồi `pnpm start` (không đo trên `pnpm dev`), Chromium của Playwright,
cửa sổ 1440×900, thêm một lần CPU ×4. Số đo giao diện ghi kèm bản build, commit và mức CPU.

**Dữ liệu:** Nhật ký có ít nhất 200 dòng với đủ cột người, đơn vị, module (để trang 50 và 100 dòng đầy); một loại chứng
từ có bản ghi có bình luận, hoạt động và một task duyệt đang chờ người đo (cho Q1–Q3); một task nhập Excel 5.000 dòng
(cho P2, P3).

**Phép đo:**

1. Bảng: `storage/ui-workflow/drawer/jank-pages.mjs` với `BASE` trỏ bản build, `PAGES=audit,types,history`, `CPU=1` và
   `CPU=4`; trước và sau C1, C2. Ghi: số lần vẽ ngoài ngăn, khối chặn dài nhất khi mở và đóng.
2. Test đếm render `tests/client/data-table-row-memo.test.tsx` (mục 1), chạy trong vitest đơn lẻ.
3. Bundle: `ANALYZE=1 pnpm build` với visualizer, rồi `node scripts/measure-bundle.mjs` đọc manifest; lưu JSON
   `raw-data` vào `storage/perf/bundle-<commit>.json` để so lần sau.
4. Lighthouse desktop và mobile, ba lần lấy trung vị, trên Home, Nhật ký, Hộp thư, một trang bản ghi; cache trống và
   cache ấm.
5. Request: HAR của một phiên mở Nhật ký, mở và đóng ba ngăn, mở trang bản ghi, mở Hộp thư; đếm request trùng path trong
   cùng 500 ms (cho Q4) và số nấc nối tiếp của trang bản ghi (cho Q1–Q3).
6. Polling: mở trang task Excel và Lịch sử trong lúc nhập 5.000 dòng, đếm request mỗi phút khi tab hiện và khi ẩn.
7. Tĩnh: `curl -sI -H 'Accept-Encoding: zstd'` cho một chunk JS, `index.html`, `favicon.ico`, một danh sách JSON; ghi
   `Cache-Control`, `Content-Encoding`, cỡ.
8. Font: tab Network trên Windows, trang tiếng Việt, ghi các tệp woff2 tải về.

### Kết quả bậc 1 (2026-11-23)

Đo trong vitest (jsdom, React dev), một worker, dưới `flock /tmp/erp2-heavy.lock`; "trước" là cùng test chạy trên code
trước khi sửa. Bảng ở `tests/client/data-table-row-memo.test.tsx` là `DataTable` 50 dòng, 8 cột, mỗi ô 3 component
đếm bằng React `<Profiler>` (giống `ActorMark`, chip, link của Nhật ký); host truyền prop viết thẳng như
`audit/events.tsx`. Đơn vị là số lần vẽ component trong ô.

| Phép đo                                                  | Trước                      | Sau                              |
| -------------------------------------------------------- | -------------------------- | -------------------------------- |
| Host vẽ lại với prop mới, cùng dữ liệu (như khi mở ngăn) | 1.200                      | 0                                |
| Chọn một dòng                                            | 1.200                      | 24                               |
| Dữ liệu mới, một dòng đổi                                | 1.200                      | 24                               |
| `useListData` đọc lại, các dòng giống hệt                | 2.400 (hai lần vẽ cả bảng) | 0                                |
| `useListData` đọc lại, một dòng đổi                      | không đo                   | 24                               |
| Thẻ phone, host vẽ lại, `renderCard` giữ tham chiếu      | 50                         | 0                                |
| Đổi định nghĩa cột                                       | mọi dòng vẽ lại            | mọi dòng vẽ lại (đúng ý)         |
| Lịch sử Excel, có task chạy, tab ẩn 60 s                 | 30 request                 | 0                                |
| Lịch sử Excel, tab hiện 10 s                             | 5 request                  | 5                                |
| Lịch sử Excel, tab hiện lại                              | chờ tới nhịp kế            | 1 request ngay, rồi 2 s một lần  |
| Trang bản ghi, request đã gửi khi bundle chưa về         | 1 (bundle)                 | 3 (bundle, bình luận, hoạt động) |

Con số 2.491 lần vẽ khi mở ngăn ở Nhật ký là phép đo Playwright trên Vite dev (mục 1), chưa đo lại: cần
`jank-pages.mjs` trên bản build (phép đo 1 ở trên). Sau C1 phần còn lại khi mở ngăn là các `Link` theo dõi địa chỉ (C3)
và khung app. Header của S1 kiểm bằng test với `registerSpaRoutes` thật; chưa `curl -I` trên tên miền vì máy đang chạy
`pnpm dev` (phép đo 7 làm khi deploy bản build).

## 8. Còn mở

Cần chủ dự án quyết:

- P2 làm chữ "Đang chờ" chuyển sang thanh tiến độ trễ tối đa 4 s. Chấp nhận, hay đi thẳng P3 khi cần?
- F1: nếu Windows tải cả `latin-ext`, có chấp nhận ký tự ngoài tiếng Việt và tiếng Anh hiện bằng font dự phòng không?
- S1: logo và icon đổi xong mất tối đa một ngày mới tới mọi người; có cần nhanh hơn (đặt tên có phiên bản) không?

Cần người điều phối giao hay quyết:

- Ngân sách bundle và Lighthouse ở mục 2 là giả định; chốt sau lần đo đầu.
- Q2 đụng server của trang bản ghi và duyệt; phối hợp với [perf-database.md](perf-database.md) về số câu thêm.
- Đã xong 2026-11-23: bản build trả HTML cho `GET /main/manifest.webmanifest` (`registerSpaRoutes` chỉ gửi tệp dưới
  `/assets`); manifest chuyển vào `public/assets/manifest.json`, test ở `tests/project/web-manifest.test.ts`.
- Locale: client nạp mọi ngôn ngữ hay chỉ ngôn ngữ đang dùng (mục 2).
- Nơi đặt `dist/client` để Caddy đọc được (S2) là việc triển khai, cần thống nhất với [perf-multiprocess.md](perf-multiprocess.md).

## 9. Rê chuột trên bảng (2026-12-02)

Chủ app: rê chuột xuống các dòng Nhật ký rất lag. Đo bằng `scripts/perf/hover-table.mjs` (Chrome trace qua CDP, tách
Style/Layout/Paint/Composite/Script, thời gian khung hình), Nhật ký 50 dòng, Vite dev, Chromium headless, máy 8 GB đang
tải (load 2–5, nên số dao động; đã lặp 3 lần).

Nguyên nhân (A/B bằng cách tiêm CSS): khi rê, mỗi dòng đi qua đổi `border-radius` của ô đầu và ô cuối sang 8px đúng lúc
hover, và `transition-colors` 150 ms của `TableRow` làm nền mờ dần; mỗi dòng bị vẽ lại nhiều khung và Layerize tới ~100 ms
ở CPU ×4. Style (`:has`, `color-mix`), Layout (0) và React (không có component nào vẽ lại khi hover) không phải thủ phạm;
ô ghim `position: sticky` góp một phần nhỏ (không sửa).

| Phép đo (CPU ×4, một lượt rê) | Trước | Sau |
| --- | --- | --- |
| Paint | 1.431–2.195 ms | 344–422 ms |
| Khung hình trên 50 ms | 15–43 | 6–7 |
| Khung hình p95 | 33–67 ms | 16,8 ms |
| CPU ×1: Paint / khung trên 50 ms | 1.328 ms / 0 | 104 ms / 0 |

Sửa ở `client/styles.css` (dùng chung mọi bảng): bo góc cố định trên ô cuộn được (trong suốt nên không thấy khi chưa
hover), `transition: none` cho dòng và ô của `data-table`; ô ghim (nền đặc) vẫn chỉ bo khi hover. Hình thức khi hover giữ
nguyên (nền xám, bo góc), chỉ mất hiệu ứng mờ dần 150 ms. Còn mở: đo lại trên bản build và trên các bảng khác; các thao
tác khác trong brief (INP khi gõ, mở ngăn, form nhiều dòng) chưa đo.

## 10. Thao tác khựng và tải trang (2026-12-02, phiên "perf-client2")

Chủ app: "nhiều chỗ tôi thao tác thấy bị khựng và lag lắm". Đo bằng `scripts/perf/measure-interactions.mjs` (Event Timing,
long task, tổng thời gian chặn), `measure-load.mjs` (tải trang) trên bản build (`dist/server/standalone.js`, bản chép
database, cổng 13200, namespace Redis riêng) và trên dev (13100), Chromium headless, máy 8 GB dùng chung (load 0,5 đến 2,
RAM trống 2,5 đến 3,8 GB lúc đo). Dữ liệu: 100 dòng mỗi danh sách, phiếu kế toán 20 dòng. Số ở bảng là một lần đo mỗi ô,
dao động khoảng 20%.

### Sửa: gõ số tiền trong form nhiều dòng (commit c8c1f13b)

Nguyên nhân: `MoneyInput` và `NumberCell` gọi `onChange` của form ở mỗi phím; form phiếu kế toán là một component lớn giữ
cả bản nháp, nên mỗi phím vẽ lại cả 20 dòng (mỗi dòng 6 ô, ô tài khoản là combobox). Cách sửa: hook
`useBufferedCommit` (`client/hooks/use-buffered-commit.ts`): ô giữ chữ đang gõ trong state của nó, form nghe giá trị cuối
sau 120 ms ngừng gõ, khi rời ô (blur) và, vẽ xong ngay (`flushSync`), trước Ctrl S. Hook luôn gọi `onChange` mới nhất, nên
thay đổi ở ô khác chen giữa không bị ghi đè. Đã thử `startTransition` quanh `onChange` và bỏ: hai lần bấm "Thêm dòng" liền
nhau, hoặc gõ ô này rồi Tab gõ ô kia khi lần vẽ trước chưa xong, dùng bản nháp cũ và mất một thay đổi (đo trên dev:
20 lần bấm liền ra 12 dòng thay vì 20). Thêm `startTransition` cho nút "Thêm dòng" cũng bị loại vì lý do đó.

| Thao tác (phiếu kế toán 20 dòng, `/accounting/journal-entries/new`) | Trước, build CPU x1 | Sau, build CPU x1 | Trước, build CPU x4 | Sau, build CPU x4 | Trước, dev | Sau, dev |
| --- | --- | --- | --- | --- | --- | --- |
| Gõ 7 phím vào ô tiền, phím chậm nhất | 120 ms | 16 ms | 472 ms | 56 ms | 320 ms | 24 ms |
| Tổng thời gian chặn cho 7 phím | 154 ms | 0 | 1540 ms | 203 ms | 1785 ms | 173 ms |
| Gõ 3 phím ở dòng cuối | 88 ms | 40 ms | 264 ms | 136 ms | 240 ms | 48 ms |

Chức năng: tổng, cân đối, kiểm lỗi vẫn theo số vừa gõ (chậm tối đa 120 ms); bấm Lưu, Tab sang ô khác, Ctrl S đều chốt số
trước. Test: `tests/client/money-input-buffer.test.tsx` (4 ca: một lần báo sau ngừng gõ, báo trước blur, báo và vẽ xong trước
Ctrl S, bỏ giá trị khi ô biến mất); 45 test màn kế toán chạy lại, hai test cũ gõ rồi kiểm ngay được sửa chờ `waitFor` hoặc rời ô.

### Sửa: tra tên trùng ở báo cáo (commit bd55d125)

Sổ cái 100 dòng cùng một dự án gửi 4 request `dimensionOptions/project?ids=...` cùng lúc, mỗi dòng một cái
(`useOptionNames`). Nay các dòng dùng chung một request đang bay; dòng biến mất không huỷ request của dòng khác. Test
`tests/client/option-names-lookup.test.tsx`.

### Thao tác còn chậm, chưa sửa (build, CPU x1 / x4)

| Thao tác | CPU x1 | CPU x4 | Nguyên nhân đã biết |
| --- | --- | --- | --- |
| Thêm dòng vào phiếu 20 dòng | 72 đến 176 ms | 328 đến 656 ms | Mọi dòng cũ vẽ lại: `JournalFields` dựng `renderCell` mới mỗi lần vẽ, `DocLines` không memo được dòng |
| Chọn một dòng ở danh sách 100 dòng | 68 ms | 392 ms | Phần lớn là Style/Paint của trình duyệt (trace x4: style 226, paint 110 ms), JS vài chục ms; chưa tách được |
| Chọn tất cả | 112 ms | 352 ms | như trên |
| Mở "Lọc" | 88 ms | 368 ms | chưa tách |
| Mở trang Sổ cái (100 dòng) | 880 ms chặn một nhịp | | hàm đo cột của `DataTable` (effect `useLayoutEffect`, `table.style.width = 'max-content'` rồi đọc `offsetWidth`): 700 ms tự thân trong profile CPU của bản build, 24% tổng thời gian CPU của trang |
| Mở trang Báo cáo tuổi nợ | 340 ms chặn | | cùng cơ chế đo cột |

Hướng xử lý đề xuất (chưa làm, cần số đo từng bước): (1) thêm dòng: cho `DocLines` memo dòng khi host khai báo "chữ ký
phụ thuộc" của ô (problems, tên bên, refs, ngôn ngữ), từng host một, bắt đầu từ phiếu kế toán; (2) `DataTable`: đếm số
lần đo cột khi tải (script `count-table-measure.mjs` chưa bắt được vì Chrome đặt `width` ở lớp khác, cần móc
`CSSStyleProperties`) rồi gộp các lượt đo, hoặc đo bằng một hàng mẫu thay vì cả 100 dòng; (3) chọn dòng: dùng Trace
`TRACE="select"` để tách style/layout/paint, nghi `:has()` của `[data-slot='table-cell']:has([data-slot='record-link'])`
(`client/styles.css`) và thanh thao tác hàng loạt làm dịch bố cục.

### Tải trang: bản build và dev (CPU x1, 1440, LCP là thời gian tới phần tử lớn nhất)

| Trang | Build, cache trống (LCP / API / script) | Build, ấm | Dev, cache trống | Dev, ấm (script) |
| --- | --- | --- | --- | --- |
| Home | 1192 ms / 9 / 34 | 848 ms | 2852 ms | 2228 ms (661) |
| Hộp thư | 1084 / 9 / 47 | 1080 | 3124 | 2212 (686) |
| Kế toán (home) | 952 / 14 / 40 | 908 | 3116 | 2448 (673) |
| Phiếu kế toán (danh sách) | 968 / 11 / 52 | 928 | 2660 | 2352 (688) |
| Phiếu thu chi | 1352 / 11 / 52 | 1308 | 3928 | 3300 (688) |
| Bảng cân đối thử | 1344 / 12 / 53 | 1284 | 4060 | 3140 (694) |
| Sổ cái | 884 / 16 / 55 (sau sửa: 13) | 864 | 3024 | 2304 (702) |
| Tuổi nợ phải thu | 1632 / 12 / 55 | 1456 | 3120 | 2124 (701) |
| Tài khoản | 1180 / 10 / 63 | 1076 | 3440 | 2648 (705) |
| Mặt hàng | 1592 / 12 / 63 | 1096 | 3348 | 2748 (705) |
| Cài đặt hệ thống | 852 / 11 / 32 | 924 | 2720 | 2352 (659) |
| Cài đặt kế toán | 1132 / 12 / 46 | 1060 | 3348 | 2912 (682) |

Phần chậm chỉ do chế độ dev: mỗi lần tải nạp 660 đến 700 module riêng (khoảng 210 thư viện trong `.vite/deps` và 450 đến
490 module của app) so với 32 đến 63 tệp của bản build; React bản phát triển vẽ chậm 2 đến 3 lần (lần gõ phím trong phiếu
320 ms trên dev so với 120 ms trên build trước khi sửa). Tải trang dev chậm hơn build khoảng 2,5 đến 3 lần ở mọi trang, kể cả
khi cache ấm (ấm chỉ nhanh hơn trống 0,5 đến 1 s). Module thư viện ở dev được trả với `Cache-Control: no-cache` (Vite
thường trả `immutable` cho `?v=`; chưa rõ vì sao ở đây là `no-cache`), nên trình duyệt hỏi lại từng module mỗi lần tải. Chưa
chỉnh gì ở `vite.config.ts` (đo cần khởi động lại dev của chủ app). Kết luận cho chủ app: dùng bản build (`pnpm build` rồi
`start`, hoặc `dist/server/standalone.js`) cho việc dùng thật; dev chỉ để sửa code.

### Request thừa còn lại (không sửa vì nằm trong plugin hoặc hook chung)

- `PUT /api/i18n/locale` hai lần mỗi lần tải trang (plugin `app-plugin-users` `locale-provider.js`: effect chạy lại khi
  `identity`, `ready`, `value` đổi). Sửa cần vá plugin; mỗi request vài ms.
- `GET /api/erp/permissions/roles` ba lần ở `/settings/accounting/settings` (ba component dùng `useRoles` cùng lúc, mỗi cái
  một `useListData`). Cần gộp request trùng ở `useListData` (mục Q4), có rủi ro đọc phải dữ liệu cũ nếu không giới hạn
  trong lần mount; chưa làm.
- Log request: `PUT /api/i18n/locale` 6.879 lần mỗi ngày, `tableSettings` 5.939 là do test Playwright (mỗi lần mở trang là một
  lần nạp app, hai PUT locale mỗi lần); một lần dùng bình thường chỉ phát sinh một lần mỗi lần tải trang. `tableSettings`
  đã có cache một lần mỗi bảng mỗi lần tải trang (`use-table-settings.ts`), `print/access` có `staleTime` 60 s.

### Chưa kiểm

Hover trên bản build ở 100 dòng và ở 1024, 768, 390, chế độ tối; test Playwright của các trang bảng; mở/đóng ngăn và đổi tab
ngăn ở CPU x4; báo cáo mở rộng cây tài khoản; hộp thoại Duyệt/Huỷ/In theo mẫu; bật tắt chế độ tối, đổi ngôn ngữ; form hoá
đơn (ô số lượng: `locator.click` hết giờ vì ô bị che, cần chỉnh script); `server.warmup` cho dev.

## 11. Phiên "perf-client3" (2026-12-02): Nhật ký, thêm dòng, yêu cầu thừa

Đo trên bản build (cùng máy, cùng dữ liệu, `scripts/perf/audit-interactions.mjs` và `measure-interactions.mjs`), 100 dòng, rộng 1440. "Trước" là bản build ngay trước phiên, "sau" là bản build có 4 commit dưới đây. Lưu ý: trước đó ghi "module thư viện của dev là no-cache" là SAI; đã kiểm, chúng là `immutable`, nên không làm plugin Vite nào.

| Thao tác (build) | CPU ×1 trước | CPU ×1 sau | CPU ×4 trước | CPU ×4 sau |
| --- | --- | --- | --- | --- |
| Nhật ký: cuộn trang xuống (khung >50 ms) | 8 khung, block 1376 ms | 0 khung, block 0 | 9 khung, block 7907 ms | 9 khung, block 2449 ms |
| Nhật ký: cuộn bảng ngang (block) | 419 ms | 148 ms | 1817 ms | 989 ms |
| Nhật ký: mở ngăn dòng (block) | 847 ms | 292 ms | 1238 ms | 1389 ms |
| Nhật ký: đóng ngăn (block) | 801 ms | 298 ms | 2974 ms | 2828 ms |
| Nhật ký: mở Lọc (sự kiện) | 272 ms | 144 ms | 936 ms | 792 ms |
| Nhật ký: đổi cỡ trang (block) | 1933 ms | 1319 ms | 5085 ms | 7191 ms |
| Phiếu bút toán: thêm dòng khi có 20 dòng (long task) | 129-134 ms | 63-77 ms | | 265-323 ms |
| Phiếu bút toán: thêm dòng khi có 100 dòng | 274-310 ms | 132-146 ms | | 603-732 ms |

Số ×4 ở các dòng ngăn/đổi cỡ trang dao động theo tải máy (máy 8 GB dùng chung), không nên đọc từng chữ số.

Nguyên nhân và cách sửa (mỗi cái một commit):
1. 758c3cbf: `useStickyHead` đặt `--data-table-head-shift` trên container mỗi khung cuộn; biến CSS được kế thừa nên mọi ô (~2400 phần tử) tính lại style mỗi khung. Giờ đặt trên `thead`. Avatar của shadcn vẽ viền bằng `mix-blend-mode: darken` nên mỗi avatar thành một nhóm paint riêng; `styles.css` ghi đè `normal`. Bỏ `[&:has([role=checkbox])]:pr-0` khỏi `ui/table.tsx` (được thử trên từng ô ở mỗi thay đổi), cột chọn lấy padding từ rule trong `styles.css`.
2. ff7d5334: `DocLines` có `cellDeps` và `rowDep`, mỗi dòng là một `RowSlot` memo; phiếu bút toán và hoá đơn mua/bán dùng. Dòng bị bỏ qua giữ closure cũ nên host phải ghi qua bản nháp mới nhất (`useLatest`, `engine.latest`). `engine.change` ổn định, `applyComputed` trả nguyên `row` khi không đổi, `useDimensions` trả mảng ổn định. Test đếm số lần vẽ ô.
3. 4b8a1919: `useListData` dùng chung lần đọc đầu đang bay (cửa sổ 100 ms, tính theo `announceDataChange`); `PUT /i18n/locale` chỉ một lần mỗi phiên (`skipRepeatedLocaleWrite`). `permissions/roles` ở `/settings/accounting/settings`: 3 yêu cầu còn 2 (hai yêu cầu còn lại bắt đầu cách nhau 160 ms nên không gộp).
4. 50ef60c6: effect `rowsSeen` của `DataTable` chỉ chạy khi hàng, độ rộng, cột đổi. Số lần đo cột (hai pass chính) không đổi: sổ cái 3, tuổi nợ 4, bút toán 2. Chưa giảm được mà vẫn giữ nguyên độ rộng cột.

Phát hiện chưa sửa: 15 rule `:has` của app trong `styles.css` (`body:has(thanh lưu)`, hộp thoại, toast, alert, sidebar, hàng chọn) làm các thao tác mở ngăn, mở Lọc, chọn trường lọc, đổi cỡ trang chậm gấp đôi trên dev (bỏ HẾT mới có tác dụng; bỏ một phần hay một cặp thì không). Sửa cần đặt dấu từ JS và viết lại các rule đó, kiểm lại hình ảnh; chờ chủ dự án quyết.

Còn trên 100 ms ở ×1 (build): mở ngăn dòng, mở Lọc, chọn trường lọc, đổi cỡ trang, chọn tất cả/bỏ chọn (~270 ms; không phải do `:has` hay `selected`), thêm dòng khi 100 dòng (~140 ms), hộp thoại Duyệt/Huỷ/menu Thao tác khác (136-256 ms), đổi ngôn ngữ (320-470 ms, tổng 1 giây). Chưa đo được: hộp thoại "In theo mẫu", mở/đóng cây tài khoản (selector chưa khớp), ô số lượng hoá đơn (nút "thêm dòng" của kịch bản hoá đơn không tìm thấy).

## 12. Phiên "perf-client4a" (2026-12-02): bỏ `:has()`, chọn tất cả, hộp thoại, đổi ngôn ngữ

Đo bằng `scripts/perf/measure-interactions.mjs` (`SCENARIOS=select,dialogs,language`, `PATH_='/accounting/journal-entries?pageSize=100'`;
danh sách thật có 59 dòng) trên bản build chạy từ bản chép database (cổng 13200, `publicOrigin` đặt về `http://127.0.0.1:13200`,
namespace Redis riêng) và trên dev (13100). Máy 8 GB dùng chung, load 1,0 đến 2,7, RAM trống 2,9 đến 3,8 GB. "Trước" của
bản build là số của mục 11 (cùng máy, cùng cách đo); chưa đo lại "trước" ở CPU ×4 trên build.

| Thao tác | Build ×1 trước (mục 11) | Build ×1 sau | Build ×4 sau | Dev ×1 trước | Dev ×1 sau |
| --- | --- | --- | --- | --- | --- |
| Chọn tất cả | 270-300 ms | 176-256 ms | 680-730 ms | 584/496/552 ms | 280/288/280 ms |
| Bỏ chọn tất cả | 270-300 ms | 168-200 ms | 660-710 ms | 480/472/504 ms | 280-296 ms |
| Mở Lọc | 144 ms | 48-80 ms | 208-360 ms | 144/120/112 ms | 96-152 ms |
| Hộp thoại Duyệt | 136 ms | 72 ms | 256 ms | 320 ms (block 1498) | 72 ms (block 402) |
| Menu "Thao tác khác" | 176 ms | 48 ms | 224 ms | 176 ms | 80-96 ms |
| Hộp thoại Huỷ | 256 ms | 88 ms | 336 ms | 232 ms | 128-144 ms |
| Hộp "In theo mẫu" (từ menu) | chưa đo | 64 ms | 256 ms | lỗi selector | 96 ms |
| Đổi ngôn ngữ (sự kiện / tới khi đổi xong) | 320-470 ms / ~1 s | 280-328 ms / 0,9-1,0 s | 1150-1180 ms / 1,9-2,0 s | 872/680 ms / 1,3-1,5 s | 408-504 ms / 1,0-2,1 s |

Số ×4 chỉ có "sau", và lượt đầu ở ×4 đọc 0 dòng (danh sách chưa vẽ xong), nên hàng đầu của bảng ×4 chỉ để tham khảo.

Nguyên nhân và cách sửa (mỗi cái một commit):
1. 93f24647: 15 rule `:has()` của `styles.css` được thay bằng dấu `data-*` đặt từ mã (`client/lib/dom-markers.ts`,
   `app-toaster.tsx`, `RecordLink`, hàng của `DataTable`, mục điều hướng, `Alert`): chi tiết ở `.agents/rules/components.md`,
   mục "Rows, custom properties and `:has`". Hình thức y hệt: `scripts/perf/has-ab.mjs` viết lại từng rule về dạng `:has()` ngay trong
   cùng trang, cùng trạng thái, chụp hai ảnh và so từng điểm ảnh: 0 điểm khác ở 1440, 1024, 768 và 390 (chạm), sáng và tối, với toast
   (thành công/lỗi/cảnh báo/thông tin/đang tải, có và không có mô tả), hộp thoại kèm toast, hàng chọn liền nhau, ô tìm, thẻ nhãn
   `.sr-only` và nhóm nhập (cả khi `aria-invalid`). Kiểm chứng ngược (rule bị tắt hẳn) cho thấy 670-21.029 điểm khác ở những trạng thái
   có tác dụng thấy được, nên phép so có độ nhạy. Không chụp được: thanh lưu (cần phiên sửa vai trò; kiểm bằng test của hook),
   huy hiệu đếm ở thanh bên (dữ liệu không có số đếm), ô liên kết bản ghi (chỉ là vùng bấm, không thấy; đã so danh sách phần tử khớp: 20 và 20).
2. 8f01b893: chọn tất cả vẽ lại mọi ô của mọi dòng (59 dòng × cột × 3 component) vì `selected` đổi ở mọi hàng. Ô thân của bảng không cây
   là một component `memo` (`DataTableBodyCell`), chỉ ô của cột chọn nhận `selected`. Test đếm 0 lần vẽ ô khi chọn một dòng hoặc tất cả.
3. 5cd3e3eb: ba drawer (bút toán, thanh toán, hoá đơn) giữ `confirm` và `warnings` trong state của mình, nên mỗi bước mở hộp Duyệt
   (hỏi, chờ cảnh báo, hiện cảnh báo) vẽ lại cả drawer. `PostingConfirm` giữ state đó, drawer chỉ gọi `ask()` qua ref. Phần lớn lợi ích
   của menu "Thao tác khác" và hộp Huỷ là do mục 1 (`body:has` chạy lại ở mỗi lần đổi DOM).
4. 87ae4d32: `useModuleSidebarDocked` gọi `getComputedStyle` trong snapshot của `useSyncExternalStore` (React gọi mỗi lần vẽ), ép tính lại
   style; đổi ngôn ngữ vẽ lại khung vài lần, riêng hàm này 127 ms. Giờ lưu cỡ chữ gốc, đọc lại khi cửa sổ đổi cỡ hoặc `class`/`data-theme`
   của `html` đổi.

Còn trên 100 ms ở build ×1: chọn tất cả / bỏ chọn (170-250 ms; còn lại là vẽ lại 59 hàng, thay thanh tiêu đề bằng thanh thao tác, Style
~120 ms và Paint ~120 ms khi `data-state` đổi trên mọi hàng; chưa tìm ra cách giảm mà không đổi hình), đổi ngôn ngữ (280-330 ms: vẽ lại
cả cây khi `t` đổi, `getBoundingClientRect` của breadcrumb và bảng, `matchRoutes` lặp), mở menu tài khoản (88-160 ms). Chưa kiểm: Playwright
của mọi trang (chỉ chạy lô ghi ở báo cáo), chế độ CPU ×4 "trước" trên build, thanh lưu và huy hiệu đếm bằng ảnh.

Script để lại: `has-ab.mjs` (so `:has()` với dấu), `measure-interactions.mjs` (kịch bản `dialogs` mở In từ menu).

## 13. Phiên "perf-client4b" (2026-12-03): đo cột, cách đo, bản dev

Đo trên bản build (cổng 13210, bản chép database, Chromium headless), 100 dòng, rộng 1440, máy 8 GB dùng chung (load 1 đến 2,
RAM trống 3 GB). **A/B sạch:** "trước" là build của HEAD `4109d5e7` (đã có phần của phiên 4a), "sau" là cùng HEAD cộng commit `33ecf68e`.

**Sửa cách đo (quan trọng):** `audit-interactions.mjs` chờ 700 ms sau mỗi thao tác. Việc xong muộn hơn (phản hồi máy chủ, vẽ lại 100 dòng)
rơi vào bước kế tiếp: bản trước hiện "sắp xếp 53 ms" và "trang sau 950 ms" trong khi sắp xếp thật ra mất 1,1 s. Dùng `SETTLE=3000` cho mọi
số đo hàng loạt; các bảng "trước" ở mục 11 và 12 cho các bước đổi dòng (sắp xếp, tìm, đổi trang) có thể thấp hơn thực tế.

| Nhật ký, build, block (ms), SETTLE=3000 | ×1 trước | ×1 sau | ×4 trước | ×4 sau |
| --- | --- | --- | --- | --- |
| Trang sau | 1211 | 744 | 5706 | 768 |
| Trang trước | 1091 | 614 | 6095 | 3533 |
| Đổi cỡ trang | 620 | 362 | 3707 | 2655 |
| Sắp xếp | 1294 | 783 | 462 | 355 |
| Gõ tìm / xoá tìm | 1339 / 1195 | 828 / 734 | 453 / 312 | 436 / 345 |
| Mở ngăn dòng | 97 | 96 | 1427 | 1071 |
| Chọn trường lọc | 119 | 92 | 622 | 569 |

Số ×4 dao động mạnh (một lần đo lệch cả giây), chỉ đọc xu hướng.

Số lần đo cột (`scripts/perf/count-table-measure.mjs`, bản build): Sổ cái 3 → 2, Nhật ký khi tải 5 → 3, mỗi lần đổi trang 3 → 1,
Tuổi nợ còn 3 (con số 4 trước phiên: nay lượt font không còn; ba lượt còn lại đều cần: số đo lần một quyết định cột nào ẩn, lần hai đo bộ cột mới, lần ba nâng thêm một cột bị ẩn). Hai nguyên nhân (commit `33ecf68e`):
1. `useFontEpoch` tính `document.fonts.ready` là một lần đổi font kể cả khi font đã tải xong trước khi bảng gắn: mỗi bảng đo thêm một lần vô ích. Nay `settled` bắt đầu bằng 1 khi `document.fonts.status === 'loaded'`.
2. Ô bị cắt mà không còn chỗ nới (Nhật ký, Sổ cái) bị đo lại tối đa 3 lần cho mỗi tập dòng. Nay vòng đo lại dừng khi lần đo ra đúng bề rộng của lần đã thấy ô bị cắt (một lần lặp không đổi gì mới bị bỏ). **Bề rộng cột giữ y hệt**: so `scripts/perf/column-widths.mjs` trước và sau, Nhật ký/Sổ cái/Tuổi nợ ở 1440, Nhật ký sau khi sang trang: giống từng pixel. Test: `tests/playwright/table-measure-passes.test.ts` (trên bản cũ hỏng: 3 lần và 5 lần), `tests/client/data-table-fonts.test.tsx`.

Mở Sổ cái khi tải (block dài nhất, ×1): 938 → 823 ms (lạnh). Khối chặn 880 ms trước đây KHÔNG chủ yếu do số lần đo: phần lớn là vẽ 100 dòng và layout bắt buộc của lần đo đầu. Còn trên 100 ms: mọi bước đổi cả tập dòng của Nhật ký (sắp xếp, tìm, đổi trang, ~600 đến 800 ms ×1: một lần đo cột còn lại và vẽ 100 dòng mới); đổi cỡ trang.

**Thêm dòng khi có 100 dòng:** không đổi (130 đến 200 ms ×1). Profile: JS chỉ 27 ms; còn lại là layout/paint của lưới 100 dòng một CSS grid (paint 90 đến 140 ms). `contain: layout style` trên ô giảm paint ~35% nhưng không giảm khối JS và có nguy cơ cắt phần tràn của ô; không áp dụng. Chưa chuyển các host `DocLines` nhỏ (thuế, lịch thanh toán, tạm ứng, tham chiếu thanh toán, tài sản, ngân sách) sang row memo: chúng chỉ có vài dòng (không đo được lợi) và mỗi ô đóng trên `update(row, …)` của bản nháp ở lần vẽ đó, nên chuyển mà không sửa từng host sang `useLatest` sẽ cho thấy dữ liệu cũ. Bút toán và hoá đơn (nơi có thể có 100 dòng) đã memo từ phiên 3. Kịch bản hoá đơn nay chạy được (chọn nhà cung cấp trước khi bấm "Thêm dòng hàng"): thêm dòng 71 ms với 1 dòng, 51 ms với 10 dòng, gõ số lượng 24 ms (dev). Cây tài khoản đo trong `measure-interactions.mjs` (nút `data-table-tree-toggle`): mở nhánh 72 ms, "Mở hết" ở Tài khoản 596 ms (dev), Bảng cân đối 108 ms; "Thu gọn hết" chưa bấm được.

**Bản dev** (chi tiết và lý do ở `.agents/rules/shell.md`, commit `9b1f7990`): không theo dõi thư mục không có mã trình duyệt (trước đây lưu một tệp docs/ hoặc scripts/ làm mọi tab đang mở tải lại), JSX runtime sản xuất cho dev (`APP_DEV_FAST_JSX=0` để tắt), `server.warmup`. `optimizeDeps.include` không thêm: log dev không có lần "optimized dependencies changed". Dev, ×1:

| Dev, ×1 | Trước | Sau |
| --- | --- | --- |
| Nhật ký trang sau (block) | 123 | 96 |
| Nhật ký đổi cỡ trang (block) | 1075 | 744 |
| Tải Sổ cái, tổng long task | 1,9 s | 1,4 s |
| Tải Nhật ký, tổng long task | 1,4 s | 0,85 s |
| LCP trang chủ, ấm | 2,3 đến 2,7 s | 2,0 đến 2,2 s |
| LCP sau khi khởi động lại dev (cache biến đổi trống) | 3,2 đến 3,4 s | 3,1 s |

Số "trước" của dev đã gồm sửa đo cột vì dev chạy mã mới ngay (A/B riêng JSX: trang sau 123 → 96 ms, cùng mã). Module nạp: khoảng 250 module chặn script, 137 từ cache, 113 hỏi lại 304 (mỗi cái 7 ms); chi phí chính của dev là React dev vẽ (jsxDEV chiếm 30% CPU), không phải số module.

Ảnh đã xem: `/tmp/erp2-perf-client4b/` (Nhật ký, Sổ cái; 1440/1024/768/390, sáng và tối, trước và sau): bố cục và bề rộng cột giống hệt. Script mới: `column-widths.mjs`, `addline-ab.mjs`, `shots.mjs`, biến `SETTLE` và `TOPN` của `audit-interactions.mjs`.

## 14. Phiên "perf-client5" (2026-12-03): đổi cả tập dòng của bảng

Đo trên bản build (cổng 13210, bản chép database, Chromium headless), 100 dòng, rộng 1440, máy 8 GB dùng chung (load 0,7 đến 2,9; RAM trống 3,4 đến 4,2 GB). "Trước" là build của commit `20abc8ce` (`/tmp/erp2-perf-client4b/dist-mine`), "sau" là cùng mã cộng `3c64c281` và `894a6e8b`. `SETTLE=3000`. Số ×4 dao động mạnh, chỉ đọc xu hướng.

| Nhật ký, block dài nhất (ms) | ×1 trước | ×1 sau | ×4 trước | ×4 sau | Dev ×1 (chỉ sau) |
| --- | --- | --- | --- | --- | --- |
| Gõ tìm | 527 | 249 | 286 | 1164 (*) | 102 |
| Xoá tìm | 647 | 247 | 393 | 1342 (*) | 486 |
| Sắp xếp | 584 | 343 | 242 (*) | 1344 (*) | 526 |
| Sắp xếp lại | 546 | 225 | 2302 | 905 | 255 |
| Trang sau | 523 | 163 | 2373 | 936 | 285 |
| Trang trước | 528 | 177 | 2319 | 786 | 297 |
| Đổi cỡ trang | 288 | 105 | 1325 | 405 | 158 |

(*) lượt đo ×4 của gõ tìm, xoá tìm và sắp xếp lần đầu không so được (bảng "trước" ×4 đọc ít dòng hơn); các dòng trang sau/trước/cỡ trang/sắp xếp lại giảm 2,3 đến 3 lần ở cả hai tốc độ. Tải trang (long task, ×1, lạnh): Nhật ký 740 → 349, Sổ cái 799 → 682, Tuổi nợ 302 → 272, hoá đơn bán 223 → 207, bút toán 250 → 254. Đo tải ×4 không dùng được (đăng nhập bị giới hạn tốc độ, trang trả về mà không có dữ liệu).

Nguyên nhân (profile Nhật ký, sắp xếp, ×1: `get offsetWidth` 338 ms của 2 s bận, `(program)` = layout/paint 680 ms, JS ~250 ms):
1. `3c64c281`, đo cột thừa: ô bị cắt vì chỗ chật (không phải đo sai) vẫn kích một lần đo lại (hai lần layout cả bảng ở bố cục tự động, thêm một lần ở bố cục cố định). Nay chỉ đo lại khi ô cần rộng hơn `naturals` của cột. Số lần đo (`count-table-measure.mjs`, `STEPS=1`): tải Nhật ký 3 → 2, trang sau 1 → 0, trang trước 1 → 0, sắp xếp lại 1 → 0. Sắp xếp lần đầu vẫn 3: cột "Đơn vị" hiện hay ẩn tuỳ dòng có đơn vị hay không (`hasUnits`), nên bộ cột đổi; đó là đo cần thiết.
2. `3c64c281`, vẽ hai bước: tập dòng mới trên 40 dòng, khi cột đã đo, vẽ 30 dòng trong tác vụ đầu và phần còn lại ở khung kế (`rAF` rồi `setTimeout 0`). Không áp dụng cho cây, nhóm, thẻ, khi đang chọn, và lần vẽ đầu (vẫn đo trên mọi dòng). Phản hồi bấm vẫn 32 đến 72 ms; khối chặn đầu tiên giảm còn khoảng 1/3. Kiểm: bề rộng cột Nhật ký và Sổ cái ở 1440, 1024, 768, tải và sau trang sau, giống từng pixel với bản trước (`column-widths.mjs`). Test mới trong `tests/playwright/table-measure-passes.test.ts` (đủ 100 dòng sau đổi trang, ≤ 1 lần đo, cùng bề rộng).
3. `894a6e8b`, ô Nhật ký: `ActionName`/`ObjectName` chạy hết hook của `useAuditLabels` trong từng ô (300 lần mỗi trang), và mỗi tra cứu đi qua cây tài nguyên i18n (`labels` chiếm 66 đến 91 ms). Ô nay nhận `labels` của trang (`ActionNameWith`/`ObjectNameWith`), `known` nhớ kết quả theo `t` và namespace.

Dữ kiện đo: một lần sắp xếp 100 dòng ×1 sau sửa còn ~340 ms (đo cột khi bộ cột đổi, vẽ 30 dòng đầu, layout/paint); mục tiêu 100 ms cho lần đầu thấy ngay vẫn đạt ở sự kiện bấm (32 ms) nhưng dữ liệu mới hiện sau 160 đến 340 ms. Chưa làm: ảo hoá dòng (Ctrl+F, in, chọn tất cả cần DOM đủ; `content-visibility` không áp được cho `<tr>`), vẽ hai bước cho lần mở đầu của Sổ cái (lần đo đầu phải thấy mọi dòng, nếu đo trên 30 dòng thì bề rộng khác), `startTransition`.

Phản hồi tức thì: mũi tên sắp xếp, số trang và ô tìm đổi trong cùng khung với cú bấm (sự kiện 32 đến 72 ms), dữ liệu cũ giữ nguyên với `RefreshIndicator` có sẵn; không thêm kiểu mờ mới.

Ảnh đã xem: `/tmp/erp2-perf-client5/shots/` (Nhật ký và Sổ cái, 1440/1024/768/390, sáng và tối, bản sau): bố cục giữ nguyên. Script: `count-table-measure.mjs` thêm `STEPS=1`.

## 15. Phiên "perf-client7" (2026-12-04): chọn tất cả, thêm dòng, đo cột, đổi ngôn ngữ

Đo trên bản build (cổng 13210), máy cùng trạng thái, xen kẽ trước/sau (`scripts/perf/ab-summary.mjs`, trung vị 3 vòng ×1, 2 vòng ×4; "sau" = `mine3`).

| Bước (dài nhất, ms) | ×1 trước | ×1 sau | ×4 trước | ×4 sau |
| --- | --- | --- | --- | --- |
| Chọn tất cả 100 dòng (bút toán) | 108 | 94 | 570 | 442 |
| Bỏ chọn tất cả | 104 | 74 | 478 | 368 |
| Chọn một dòng | 63 | 57 | 320 | 289 |
| Mở bộ lọc | 0 | 0 | 196 | 154 |
| Thêm dòng khi đã có 100 dòng (style + layout + paint) | 138 | 48 | 403 | 239 |
| Gõ tìm (Nhật ký) | 286 | 241 | không so được | |
| Sắp xếp lần đầu (Nhật ký) | 369 | 333 | không so được | |
| Trang sau / trước / cỡ trang | 194 / 166 / 99 | 193 / 179 / 98 | | |
| Tải Sổ cái (lạnh) | 814 | 776 | | |
| Đổi ngôn ngữ (thời gian tới khi đổi xong) | 202 | 200 | | |

Nguyên nhân và sửa:
1. **Chọn tất cả và thêm dòng: `transition-colors` trên mọi primitive.** Mỗi ô, nút, checkbox trong bảng và lưới dòng chứng từ mang `transition-colors`; đổi trạng thái 100 dòng khởi động hàng trăm hiệu ứng mờ, trình duyệt vẽ từng khung của chúng. Thử trên bản base bằng cách xoá/thêm luật qua CSSOM (`sort-probe.mjs` với `RMRULES`, `ADDCSS`): chỉ luật `transition` là đáng kể (giả thuyết `:has()`, `--row-surface`, `animation` đã loại bằng số đo). Sửa: một luật không nằm trong layer ở `client/styles.css` (nên không cần `!important`) tắt `transition` cho mọi phần tử và `::before`/`::after` dưới `data-table` và `doc-lines`. Test: `tests/client/list-no-transitions.test.ts`. Hiệu ứng mờ vẫn có ở nơi khác (nút, ô nhập ngoài bảng).
2. **Đo cột: lần layout thứ ba.** `clientWidth` của chỗ chứa đọc sau khi trả `width` bảng về auto ép layout đầy đủ lần ba; nay đọc trước khi đặt `max-content` (kết quả giống hệt vì chỗ chứa không phụ thuộc bề rộng bảng). Thêm tái dùng `naturals` giữa các lần đo khi cùng dòng, font, chỗ chứa, cột đầu/cuối, một tầng đầu bảng, không cây/nhóm và mọi cột đã có bề rộng tự nhiên (`measureCacheRef`); khi đó bỏ lượt `max-content`. Test: `tests/client/data-table-measure-reuse.test.tsx` (bản cũ: 2 lượt, bản mới: 1 lượt; trên cây trước test này đỏ). Hiệu quả đo được nhỏ và nằm gần ngưỡng nhiễu (gõ tìm 286 → 241, sắp xếp 369 → 333); giữ vì bề rộng cột giống từng pixel (`column-widths.mjs`, 7 bảng × 1440/1024/768/390, trước/sau diff rỗng).
3. **Sắp xếp lần đầu của Nhật ký không đổi về bản chất.** Cột "Đơn vị" (`hasUnits`) hiện/ẩn theo dữ liệu nên bộ cột đổi và khoá đo đổi; lần đo lại đó cần thiết nếu muốn bề rộng đúng, và cột trống cố định sẽ làm đổi giao diện, nên không làm.
4. **Đổi ngôn ngữ: tải sẵn không có lợi, đã bỏ.** Tải sẵn các ngôn ngữ khác sau 400 ms khi mở menu: ở lần dừng 1500 ms thời gian tới khi đổi xong 211 → 199 ms (trước 202, sau 200 khi không dừng), trong nhiễu; diff đã bỏ lưu ở `/tmp/erp2-perf-client7/language-prefetch.diff`. Phần lớn 200 ms là dựng lại giao diện, không phải tải.

Còn trên 100 ms: sắp xếp/phân trang/gõ tìm trên 100 dòng (170 đến 330 ms ×1; layout và vẽ 100 dòng, đã nêu ở mục 14), tải Sổ cái (~780 ms), đổi ngôn ngữ (~200 ms), thêm dòng ×4 (239 ms), chọn tất cả ×4 (442 ms).
Chưa kiểm: số lượt đo cột sau sửa (probe `sort-probe.mjs` không bắt được lượt trên bản build), bút toán với 100 dòng ở ×4 khi nhiều người dùng, Inbox (phiên khác phụ trách).

## Nguồn

- [react.dev: memo](https://react.dev/reference/react/memo)
- [react.dev: useCallback](https://react.dev/reference/react/useCallback)
- [react.dev: useDeferredValue](https://react.dev/reference/react/useDeferredValue)
- [TanStack Table: Column resizing performant example](https://tanstack.com/table/v8/docs/framework/react/examples/column-resizing-performant)
- [TanStack Table: Virtualization](https://tanstack.com/table/latest/docs/framework/react/guide/virtualization)
- [TanStack Table: Virtualized rows example](https://tanstack.com/table/v8/docs/framework/react/examples/virtualized-rows)
- [TanStack Table: React Compiler](https://tanstack.com/table/latest/docs/framework/react/guide/react-compiler)
- [TanStack Query: Important defaults](https://tanstack.com/query/v5/docs/framework/react/guides/important-defaults)
- [TanStack Query: Polling](https://tanstack.com/query/latest/docs/framework/react/guides/polling)
- [TanStack Query: Request waterfalls](https://tanstack.com/query/latest/docs/framework/react/guides/request-waterfalls)
- [TanStack Query: Prefetching & Router Integration](https://tanstack.com/query/latest/docs/framework/react/guides/prefetching)
- [TanStack Query: useQuery (structuralSharing)](https://tanstack.com/query/latest/docs/framework/react/reference/functions/useQuery)
- [TanStack Query: Migrating to v5 (replaceEqualDeep)](https://tanstack.com/query/latest/docs/framework/react/guides/migrating-to-v5)
- [react-router #10339: useLocation re-renders](https://github.com/remix-run/react-router/issues/10339)
- [react-router #9640: useLocation và useSearchParams vẽ lại khi điều hướng](https://github.com/remix-run/react-router/issues/9640)
- [Vite: Build options](https://vite.dev/config/build-options)
- [Vite: Backend integration (manifest)](https://vite.dev/guide/backend-integration)
- [Vite: Rolldown integration](https://v7.vite.dev/guide/rolldown)
- [npm: rollup-plugin-visualizer](https://www.npmjs.com/rollup-plugin-visualizer)
- [Lighthouse CI: configuration](https://github.com/GoogleChrome/lighthouse-ci/blob/main/docs/configuration.md)
- [web.dev: Optimize long tasks](https://web.dev/articles/optimize-long-tasks)
- [web.dev: Optimize INP](https://web.dev/articles/optimize-inp)
- [web.dev: Prevent unnecessary network requests with the HTTP cache](https://web.dev/articles/http-cache)
- [web.dev: Love your cache](https://web.dev/articles/love-your-cache)
- [web.dev: Reduce web font size](https://web.dev/articles/reduce-webfont-size)
- [web.dev: Best practices for fonts](https://web.dev/articles/font-best-practices)
- [Caddy: encode](https://caddyserver.com/docs/caddyfile/directives/encode)
- [Caddy: file_server](https://caddyserver.com/docs/caddyfile/directives/file_server)
- [Caddy: header](https://caddyserver.com/docs/caddyfile/directives/header)
- [Caddy: reverse_proxy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)
- [Lucide React](https://lucide.dev/guide/packages/lucide-react)
- Skill realtime của app: [.agents/skills/nocobase-realtime/SKILL.md](../../.agents/skills/nocobase-realtime/SKILL.md)
