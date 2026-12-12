import { CSSObject, styled } from "@mui/material";
import { colors, glassStyle, sizes } from "@/styles";

import MuiIconButton from "@mui/material/IconButton";
import { StyledOptions } from "@emotion/styled";

// the same glass as Button's translucent and outlined variants (see glassStyle)
const translucentStyle = (color = colors.accent) =>
  glassStyle(color) as CSSObject;

const outlinedStyle = (color = colors.accent) =>
  glassStyle(color, 0.6) as CSSObject;

export type IconButtonProps = {
  variant?: "default" | "translucent" | "outlined";
};

const options: StyledOptions = {
  shouldForwardProp: (prop) => prop !== "variant",
};

export const IconButton = styled(
  MuiIconButton,
  options
)<IconButtonProps>(({ variant, color, size }) => {
  variant = variant || "default";
  color = color || "accent";

  const styles: CSSObject[] = [
    {
      aspectRatio: "1 / 1",
      height: sizes[size || "medium"],
    },
  ];

  if (variant === "translucent") styles.push(translucentStyle(colors[color]));
  if (variant === "outlined") styles.push(outlinedStyle(colors[color]));

  return styles;
});
