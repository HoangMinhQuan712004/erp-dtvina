import { IDENTITY_TONES, toneOf, type IdentityTone } from '#components/tone';

/**
 * The identity tone of an organisation unit (docs/design/visual-language.md, "Gán màu cho từng thứ"): a unit takes the
 * tone of the top-level unit that contains it, so a whole branch of the tree reads as one block. The top-level unit's
 * stored tone (`orgUnits.tone`, step 5 of that doc) wins when `storedTone` knows it; otherwise it is hashed from its id.
 *
 * `parentOf` walks up the tree when the caller has it (the Organization tree, `GET /api/org/units`); without it, such
 * as for a viewer who may not read the tree, the unit's own id is hashed, which is right for a top-level unit and a
 * stable stand-in for a sub-unit. Reuse this everywhere a unit is coloured so one unit keeps one colour.
 */
export function unitToneOf(
  unitId: string,
  parentOf?: (id: string) => string | null | undefined,
  storedTone?: (id: string) => string | null | undefined,
): IdentityTone {
  let root = unitId;
  if (parentOf) {
    // A cycle in bad data must not hang the page: stop after as many steps as there can be units.
    const seen = new Set<string>([root]);
    for (let parent = parentOf(root); parent && !seen.has(parent);) {
      root = parent;
      seen.add(parent);
      parent = parentOf(root);
    }
  }
  const stored = storedTone?.(root);
  return IDENTITY_TONES.includes(stored as IdentityTone)
    ? (stored as IdentityTone)
    : toneOf(root);
}
