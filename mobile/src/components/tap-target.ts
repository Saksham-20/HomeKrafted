/**
 * The tag a control wears when its touch area is bigger than its box.
 *
 * A `hitSlop` genuinely enlarges what a thumb can hit, and it is the
 * right answer for a line of text inside a card — the kitchen's name on a
 * `KitchenCard` is 20pt tall and giving it 44 would push the card's own
 * layout around for no gain. But `hitSlop` is invisible to the
 * accessibility tree, so the simulator sweep measured the 20pt box and
 * reported eight working links as under the floor on every run. A check
 * that cries wolf gets ignored, which is the same failure as one that
 * stays silent.
 *
 * So a control that pays for its target in `hitSlop` says so, on itself,
 * and `scripts/sim-sweep.mjs` reads it back through `AXUniqueId` (which
 * is what React Native's `testID` becomes on iOS). The sweep still counts
 * them and still prints them — under their own heading, as a claim
 * somebody made rather than a measurement — because a tag is not a
 * measurement and the point is that a person can see the list.
 *
 * Only put it on a control whose `hitSlop` actually reaches 44pt in both
 * directions.
 */
export const HIT_SLOP_TAP_TARGET = "tap44-hitslop";
