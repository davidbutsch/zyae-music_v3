import { BottomSheetMenu, PopoverMenu, PopupMenu } from "../components";

import { theme } from "@/styles";
import { useMediaQuery } from "@mui/material";
import { ComponentType, useState } from "react";
import { MenuElementProps } from "../types";

// A menu is drawn only once it has been opened (then it stays, for its closing
// animation). Every track row has three or four menus; drawn closed, with their headers
// and options, they made each row several times heavier to render.
const lazy = (Menu: ComponentType<MenuElementProps>) => {
  const Lazy = ({ opened, ...props }: MenuElementProps & { opened: boolean }) =>
    opened || props.isOpen ? <Menu {...props} /> : null;
  Lazy.displayName = `Lazy(${Menu.name})`;
  return Lazy;
};
const LazyPopover = lazy(PopoverMenu);
const LazyPopup = lazy(PopupMenu);
const LazySheet = lazy(BottomSheetMenu);

type UseMenuOptions = {
  variant: "popup" | "popover" | "sheet";
};

export const useMenu = (props?: UseMenuOptions) => {
  const xs = useMediaQuery(theme.breakpoints.only("xs"));

  const [anchorEl, setAnchorEl] = useState<HTMLElement>();
  const isOpen = !!anchorEl;
  const [opened, setOpened] = useState(false);
  if (isOpen && !opened) setOpened(true);

  const onOpen = (event: React.MouseEvent<HTMLElement>) =>
    setAnchorEl(event.currentTarget);

  const onClose = () => setAnchorEl(undefined);

  // opens from code, next to this element (for a menu opened from another menu)
  const openAt = (element: HTMLElement) => setAnchorEl(element);

  const Element =
    props?.variant === "popover"
      ? LazyPopover
      : props?.variant === "popup"
      ? LazyPopup
      : props?.variant === "sheet"
      ? LazySheet
      : xs
      ? LazySheet
      : LazyPopover;

  const elementProps = { isOpen, anchorEl, onOpen, onClose, opened };

  // how its options are laid out (OptionsList's variant)
  const variant: "sheet" | "popover" =
    Element === LazySheet ? "sheet" : "popover";

  return {
    Element,
    variant,
    elementProps,
    isOpen,
    open: onOpen,
    openAt,
    close: onClose,
  };
};
