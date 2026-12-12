import { alpha } from "@mui/material";

// A glass pill: a faint tinted fill and a hairline rim that catches the light along
// the top edge. The rim is drawn with inset shadows rather than a border, so it does
// not change the button's size, and half a CSS pixel wide, so it stays a hairline on
// high density screens. It takes the button's text colour (currentColor), so buttons
// recoloured in place (artist and mood colours) get a matching rim.
// No backdrop blur: buttons are many (one per card in sliders) and iOS repaints
// every blurred element while anything behind it moves.
const rim = (amount: number) =>
  `color-mix(in srgb, currentColor ${amount}%, transparent)`;

export const glassStyle = (color: string, strength = 1) => ({
  color,
  backgroundColor: alpha(color, 0.06 * strength),
  boxShadow: [
    `inset 0 0.5px 0 ${rim(28)}`,
    `inset 0 0 0 0.5px ${rim(12)}`,
    `0 2px 10px ${alpha("#000", 0.1)}`,
  ].join(", "),
  transition:
    "background-color 250ms cubic-bezier(0.4, 0, 0.2, 1), box-shadow 250ms cubic-bezier(0.4, 0, 0.2, 1), transform 150ms ease",
  "&:hover": {
    backgroundColor: alpha(color, 0.12 * strength),
  },
  "&:active": {
    backgroundColor: alpha(color, 0.16 * strength),
    transform: "scale(.97)",
  },
});
