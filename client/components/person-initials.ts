/** The sizes of `PersonAvatar` (`#components/person-avatar`). */
export type PersonAvatarSize = 24 | 32 | 40 | 48;

/** The first letter of a word with any accent it carries, whether the name came composed or decomposed. */
function firstLetter(word: string): string {
  const match = /[\p{L}\p{N}]\p{M}*/u.exec(word);
  return (match?.[0] ?? '').normalize('NFC');
}

/**
 * The letters a person's avatar shows when there is no photo (visual-language.md, "Chữ viết tắt trên avatar").
 * A Vietnamese name is called by its last word, so a 24px avatar shows that word's first letter ("Nguyễn Văn An" is
 * "A"); from 32px it shows the first letters of the first and the last word ("NA"). A one-word name shows one
 * letter at every size. Letters keep their accents ("Đặng Thị Ánh" is "ĐÁ").
 */
export function initialsOf(name: string, size: PersonAvatarSize): string {
  const words = name
    .normalize('NFC')
    .split(/\s+/u)
    .map(firstLetter)
    .filter(Boolean);
  if (words.length === 0) return '';
  const last = words.at(-1)!;
  const letters = size === 24 || words.length === 1 ? last : words[0] + last;
  return letters.toLocaleUpperCase('vi');
}
