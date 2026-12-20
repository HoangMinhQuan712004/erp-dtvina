import { useFeatureOff } from '#lib/features';

/**
 * Sản xuất keeps its money in the information group "Giá và chi phí" (docs/design/san-xuat-mau.md, "Ẩn tiền với người
 * làm sản xuất"). The type's description arrives without the group's fields for a person who may not view it, so the
 * presence of one head field of the group tells the screen whether to draw any money at all. Kế toán off hides it too:
 * the two layers add up, and either one is enough to take every price, cost and "Cập nhật giá" off the screen.
 */
export function useNoMoney(
  description:
    { readonly fields: readonly { readonly name: string }[] } | undefined,
  probe: string,
): boolean {
  const noAccounting = useFeatureOff('accounting');
  if (noAccounting) return true;
  return description
    ? !description.fields.some((field) => field.name === probe)
    : false;
}
