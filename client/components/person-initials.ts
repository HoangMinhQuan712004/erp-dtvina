/** The sizes of `PersonAvatar` (`#components/person-avatar`). */
export type PersonAvatarSize = 24 | 32 | 40 | 48;

/** The first letter of a word with any accent it carries, whether the name came composed or decomposed. */
function firstLetter(word: string): string {
  const match = /[\p{L}\p{N}]\p{M}*/u.exec(word);
  return (match?.[0] ?? '').normalize('NFC');
}

/**
 * The letters a person's avatar shows when there is no photo (visual-language.md, "Chữ viết tắt trên avatar").
 * One rule at every size and on every screen: the first letters of the last two words ("Nguyễn Văn An" is "VA"), so
 * a person is never "VK" in the list and "TK" on their profile. A one-word name shows one letter. Letters keep their
 * accents ("Đặng Thị Ánh" is "TÁ").
 */
export function initialsOf(name: string): string {
  const words = name
    .normalize('NFC')
    .split(/\s+/u)
    .map(firstLetter)
    .filter(Boolean);
  if (words.length === 0) return '';
  return words.slice(-2).join('').toLocaleUpperCase('vi');
}
