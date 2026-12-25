/**
 * The unit whose head is the head of the company: the board of directors, told among several top units by its name. The
 * organisation chart draws it above every other unit and approval climbs to it ("Cấp trên"): both ask here.
 */
export function isBoardTitle(title: string): boolean {
  return /giam doc|director|board|lanh dao/u.test(
    title
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/đ/giu, 'd')
      .toLowerCase(),
  );
}
