import { alpha } from "@mui/material";

// A glass pill: a faint tinted fill and a thin rim that catches the light at an angle,
// as Apple's glass does (see rimGradient). The rim is a gradient ring on ::before,
// masked to the edge, so it does not change the button's size. It takes the button's text
// colour (currentColor), so buttons recoloured in place (artist and mood colours)
// get a matching rim. (The artist banner's buttons draw their own ring on ::before,
// with the same properties, which replace these.)
// No backdrop blur: buttons are many (one per card in sliders) and iOS repaints
// every blurred element while anything behind it moves.
const rim = (amount: number) =>
  `color-mix(in srgb, currentColor ${amount}%, transparent)`;

// As Apple's glass: a highlight on the top left and a near-equal one on the bottom
// right, easing (not dropping) into dimmer sides at the top right and bottom left,
// which stay visible, so the whole edge reads as one ring.
const rimGradient = (strength: number) =>
  `linear-gradient(135deg, ${[
    `${rim(28 * strength)} 0%`,
    `${rim(16 * strength)} 18%`,
    `${rim(8 * strength)} 38%`,
    `${rim(7 * strength)} 62%`,
    `${rim(13 * strength)} 82%`,
    `${rim(22 * strength)} 100%`,
  ].join(", ")})`;

/**
 * The glass rim alone, as a ::before style: a 1px gradient ring masked to the edge,
 * in the element's text colour (the element needs a position and a border radius).
 */
export const glassRing = (strength = 1) => ({
  content: '""',
  position: "absolute",
  inset: 0,
  borderRadius: "inherit",
  // a full pixel, as Apple's: a half pixel hairline read as no rim at all
  padding: "1px",
  backgroundImage: rimGradient(strength),
  WebkitMask: "linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)",
  WebkitMaskComposite: "xor",
  maskComposite: "exclude",
  pointerEvents: "none",
});

export const glassStyle = (color: string, strength = 1) => ({
  color,
  backgroundColor: alpha(color, 0.06 * strength),
  boxShadow: `0 2px 10px ${alpha("#000", 0.1)}`,
  transition:
    "background-color 250ms cubic-bezier(0.4, 0, 0.2, 1), box-shadow 250ms cubic-bezier(0.4, 0, 0.2, 1), transform 150ms ease",

  // the outer weaker variants (outlined) keep a visible rim
  "&::before": glassRing(Math.max(strength, 0.8)),

  "&:hover": {
    backgroundColor: alpha(color, 0.12 * strength),
  },
  "&:active": {
    backgroundColor: alpha(color, 0.16 * strength),
    transform: "scale(.97)",
  },
});
