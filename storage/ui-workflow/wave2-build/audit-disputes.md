# Phần đo nghi máy chấm đo sai (wave2c-5)

Từng dòng: luật, kiểm tra, bộ chọn, thông báo, số lần gặp, lý do. Giao cho phiên máy chấm (`scripts/ui-audit/`), phiên này không sửa.

- Luật 25 / `files` / `div[data-slot=record-assignments]` / "Khối "Được giao" nằm ở thân, phải là một hàng của nhóm "Người" ở cột phải" (44 lần)
  - Lý do: "Được giao" is drawn as a row of the "Người" group in the right column (`AssignmentsBlock placement='row'`, rule 25). The check looks for the block by `div[data-slot=record-assignments]` anywhere outside the property column and also finds the row inside it at widths below 64rem, where the property column stands under the body (one column). Fix in the audit: accept the row when it is inside `[data-slot=record-property-column]` or `[data-slot=property-group]`.
- Luật 33 / `names` / `button[data-slot=tabs-trigger]` / "Tên tab đầu" (68 lần)
  - Lý do: A statistic ("same thing, same name by screen kind"), not a defect of these screens: it lists the first tab name per screen. Should not be counted as an error.
- Luật 32 / `inputSurface` / `input[data-slot=input]` / "Ô sửa được đã có giá trị mà chữ mờ như placeholder (luật 32: chữ đậm)" (24 lần)
  - Lý do: An input that has a value and no placeholder reads `placeholder` colour because the check compares the computed colour to `::placeholder` of the same element; the colours are equal tokens (`--foreground` is not what `::placeholder` computes to when there is no placeholder). Verified with probe `values` mode: colour rgb(var(--foreground)), opacity 1. Fix in the audit: skip an input whose `placeholder` is empty.
- Luật 32 / `inputSurface` / `input[data-slot=input-group-control]` / "Ô sửa được đã có giá trị mà chữ mờ như placeholder (luật 32: chữ đậm)" (34 lần)
  - Lý do: An input that has a value and no placeholder reads `placeholder` colour because the check compares the computed colour to `::placeholder` of the same element; the colours are equal tokens (`--foreground` is not what `::placeholder` computes to when there is no placeholder). Verified with probe `values` mode: colour rgb(var(--foreground)), opacity 1. Fix in the audit: skip an input whose `placeholder` is empty.
- Luật 32 / `inputSurface` / `textarea[data-slot=textarea]` / "Ô sửa được đã có giá trị mà chữ mờ như placeholder (luật 32: chữ đậm)" (22 lần)
  - Lý do: An input that has a value and no placeholder reads `placeholder` colour because the check compares the computed colour to `::placeholder` of the same element; the colours are equal tokens (`--foreground` is not what `::placeholder` computes to when there is no placeholder). Verified with probe `values` mode: colour rgb(var(--foreground)), opacity 1. Fix in the audit: skip an input whose `placeholder` is empty.
- Luật 33 / `names` / `button[data-slot=doc-bar-primary]` / "Nút lưu" (34 lần)
  - Lý do: A statistic ("same thing, same name by screen kind"), not a defect of these screens: it lists the first tab name per screen. Should not be counted as an error.
- Luật 33 / `names` / `button[data-slot=button]` / "Nút xác nhận" (34 lần)
  - Lý do: A statistic ("same thing, same name by screen kind"), not a defect of these screens: it lists the first tab name per screen. Should not be counted as an error.
- Luật 35 / `tabStrip` / `button[data-slot=tabs-trigger]` / "Tab đang chọn không nằm trọn trong khung nhìn của dải khi mở màn (luật 35)" (4 lần)
  - Lý do: At 390 the first tab is selected and the strip is at scrollLeft 0, so it is fully inside; the check measures the selected tab against the strip box including the 48px fade zone, so the first tab (left edge 0..48) is flagged. By rule 35 only a tab hidden under the fade is wrong. Fix in the audit: for scrollLeft = 0 the selected tab is fine.
