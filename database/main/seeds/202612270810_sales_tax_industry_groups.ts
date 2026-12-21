import { defineSeed } from '@nocobase/db';

/**
 * Bán hàng đợt 6 (docs/design/ban-hang-fields/dot-6-nganh-thue-dia-diem.md): the four tax industry groups of Điều 12 khoản 2 Luật
 * GTGT, each with the rate of VAT the law gives it, and the head office.
 *
 * Every number is checked against the text, line by line, in `storage/legal-sources/mua-hang/vbhn114-luat-gtgt.txt` (VBHN 114/VBHN-VPQH
 * of 20/5/2026). Điều 12 khoản 2 is at :156; the rates of the "Tỷ lệ % để tính thuế giá trị gia tăng" are at :162:
 *   :163 b1) Phân phối, cung cấp hàng hóa: 1%;
 *   :164 b2) Dịch vụ, xây dựng không bao thầu nguyên vật liệu: 5%;
 *   :165 b3) Sản xuất, vận tải, dịch vụ có gắn với hàng hóa, xây dựng có bao thầu nguyên vật liệu: 3%;
 *   :166 b4) Hoạt động kinh doanh khác: 2%;
 * The names are the law's words, in the law's order (b1 to b4 are G1 to G4).
 *
 * `effectiveFrom` 2025-07-01: Luật 48/2024/QH15 has effect "từ ngày 01 tháng 7 năm 2025" (vbhn114-luat-gtgt.txt:7 and Điều 18 khoản 1, :241); only
 * khoản 25 Điều 5 and Điều 17 are from 01/01/2026 (Điều 18 khoản 2, :242), so Điều 12 has the first day. The merged text does not say which
 * law gave each point its words, so no earlier day is claimed. This is the day and the numbers of `vat.directRate.*` in
 * `202612220300_legal_parameters`; `tests/server/sales-tax-groups.test.ts` reads the lines above and fails when a name, a rate or a line differs.
 *
 * Only VAT is here: the personal income tax rates by group (Luật TNCN 109/2025/QH15 Điều 7) belong to the household book and the 04/GTGT
 * return, and are added with them. The head office: one row named "Trụ sở chính" with the company's own address, with no e-invoice code (no article
 * gives the code a form, so it is left for the person to type). Each row is created only when none of its code exists, so a row a person
 * has corrected is never overwritten.
 */
export const TAX_INDUSTRY_SEED = [
  {
    code: 'G1',
    name: 'Phân phối, cung cấp hàng hóa',
    rate: 1,
    line: 163,
  },
  {
    code: 'G2',
    name: 'Dịch vụ, xây dựng không bao thầu nguyên vật liệu',
    rate: 5,
    line: 164,
  },
  {
    code: 'G3',
    name: 'Sản xuất, vận tải, dịch vụ có gắn với hàng hóa, xây dựng có bao thầu nguyên vật liệu',
    rate: 3,
    line: 165,
  },
  {
    code: 'G4',
    name: 'Hoạt động kinh doanh khác',
    rate: 2,
    line: 166,
  },
] as const;

export const TAX_INDUSTRY_EFFECTIVE_FROM = '2025-07-01';

/** `normalizeSearch` of the documents: lower case, no accents, "đ" as "d". */
const normal = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Mn}/gu, '')
    .replace(/[đĐ]/gu, 'd')
    .toLowerCase()
    .replace(/[|\s]+/gu, ' ')
    .trim();

export default defineSeed({
  name: '202612270810_sales_tax_industry_groups',
  async run(seed) {
    const now = new Date();
    const groups = seed.repository('taxIndustryGroups');
    const rates = seed.repository('taxIndustryRates');
    for (const [index, group] of TAX_INDUSTRY_SEED.entries()) {
      const id = `tax-industry-${group.code.toLowerCase()}`;
      if (!(await groups.exists({ filter: { code: group.code } })))
        await groups.createOne({
          values: {
            id,
            code: group.code,
            active: true,
            name: group.name,
            searchText: `|${[group.code, group.name].map(normal).join('|')}|`,
            createdAt: now,
            updatedAt: now,
          },
        });
      const rateId = `${id}-vat-${TAX_INDUSTRY_EFFECTIVE_FROM}`;
      if (!(await rates.exists({ filter: { id: rateId } })))
        await rates.createOne({
          values: {
            id: rateId,
            documentId: id,
            sort: index + 1,
            kind: 'vat',
            rate: group.rate,
            effectiveFrom: TAX_INDUSTRY_EFFECTIVE_FROM,
          },
        });
    }

    const locations = seed.repository('businessLocations');
    if (await locations.exists({ filter: { isHead: true } })) return;
    const company = await seed.query
      .selectFrom('companies')
      .select(['address'])
      .where('id', '=', 'main')
      .executeTakeFirst<{ address: string | null }>();
    const name = 'Trụ sở chính';
    if (await locations.exists({ filter: { name } })) return;
    await locations.createOne({
      values: {
        id: 'business-location-head',
        code: 'TS',
        active: true,
        name,
        address: company?.address ?? null,
        isHead: true,
        searchText: `|${['TS', name, company?.address ?? ''].map(normal).join('|')}|`,
        createdAt: now,
        updatedAt: now,
      },
    });
  },
});
