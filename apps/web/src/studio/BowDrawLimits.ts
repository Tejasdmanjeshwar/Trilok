/**
 * The bow's draw limits, shared by the live bow (StudioLiveBow) and the bake
 * checks for drawn bow clips (scripts/bake-c66-mixamo-packs.mjs). A clip that
 * draws a bow must keep them on every drawn frame, on the target body.
 */
/** The draw hand counts as on the string within this angle of the bow
 * forearm (the arrow line runs back along the bow arm). */
export const ON_STRING_MAX_DEGREES=60;
/** Longest believable draw, in bow limb lengths (about 1.3 m on the default
 * bow): beyond it the hands are apart, not drawing. */
export const MAX_DRAW_LIMB_LENGTHS=2;
/** The default bow's limb length (m; StudioArchery scales it per body). */
export const DEFAULT_LIMB_LENGTH_METERS=.64;
/** At the anchor the draw hand is at the face: its knuckles within this of
 * the head joint (archery form: the string at the chin or nose). */
export const ANCHOR_MAX_METERS=.3;
/** The string leaves when the draw hand snaps off it faster than this (m/s,
 * relative to the hips): the release marker of a drawn clip. */
export const RELEASE_MIN_SPEED_MPS=3;
