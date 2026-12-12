import { Components, Theme, alpha } from "@mui/material";

import { colors } from "../colors";
import { glassStyle } from "../glass";
import { sizes } from "../sizes";
import { theme } from "..";

// translucent and outlined ("halo") buttons are both glass now; outlined is lighter
const translucentStyle = (color = colors.accent) => glassStyle(color);

// MUI draws its own border on outlined buttons: the glass rim replaces it
const outlinedStyle = (color = colors.accent) => ({
  ...glassStyle(color, 0.6),
  border: "none",
  "&:hover": { ...glassStyle(color, 0.6)["&:hover"], border: "none" },
});

// filled buttons keep their colour and gain the same rim
const containedStyle = () =>
  theme.unstable_sx({
    boxShadow: `inset 0 0.5px 0 ${alpha("#fff", 0.36)}, inset 0 -0.5px 0 ${alpha(
      "#000",
      0.12
    )}, 0 2px 10px ${alpha("#000", 0.16)}`,
  });

export const MuiButton: Components<Theme>["MuiButton"] = {
  styleOverrides: {
    root: ({ ownerState, theme }) => {
      const variant = ownerState.variant || "text";
      const size = ownerState.size || "medium";
      const color = ownerState.color || "accent";

      const styles = [
        theme.unstable_sx({
          px: { small: 1.25, medium: 1.5, large: 2 }[size],
          height: sizes[size],
          minWidth: "fit-content",

          display: "flex",
          gap: 1,

          borderRadius: sizes[size] / 2,
          whiteSpace: "nowrap",

          "&.Mui-disabled": {
            opacity: 0.72,
          },
        }),
      ];

      if (variant === "translucent")
        styles.push(translucentStyle(colors[color]));
      if (variant === "outlined") styles.push(outlinedStyle(colors[color]));
      if (variant === "contained") styles.push(containedStyle());

      return styles;
    },
  },
  defaultProps: {
    color: "accent",
    disableElevation: true,
  },
};
