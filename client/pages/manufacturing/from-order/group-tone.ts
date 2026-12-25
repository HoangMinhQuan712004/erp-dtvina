import { toneOf, type IdentityTone } from '#components/tone';

/**
 * The colour of an item group, the same wherever it is drawn. The three lines of goods of the approved mock keep its
 * colours, known by the word in their name; any other group takes the colour of its id.
 */
const NAMED: readonly (readonly [RegExp, IdentityTone])[] = [
  [/(^|\s)khuôn(\s|$)/iu, 'violet'],
  [/(^|\s)(nhựa|khay)(\s|$)/iu, 'teal'],
  [/(^|\s)sơn(\s|$)/iu, 'orange'],
];

export function groupTone(group: {
  readonly id: string;
  readonly name: string;
}): IdentityTone {
  const name = group.name.normalize('NFC');
  return NAMED.find(([word]) => word.test(name))?.[1] ?? toneOf(group.id);
}
