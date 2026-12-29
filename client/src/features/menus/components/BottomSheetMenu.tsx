import { BottomSheet, BottomSheetRef } from "react-spring-bottom-sheet";

import { MenuElementProps } from "../types";
import { useRef } from "react";

/** room kept above a sheet as tall as the screen allows */
const TOP_GAP = 16;

/**
 * The height of the status bar area (iPhone home-screen app: the page runs under it),
 * read from the safe-area inset through a throwaway element.
 */
const safeAreaTop = () => {
  const probe = document.createElement("div");
  probe.style.cssText =
    "position:fixed;top:0;visibility:hidden;padding-top:env(safe-area-inset-top, 0px)";
  document.body.appendChild(probe);
  const top = parseFloat(getComputedStyle(probe).paddingTop) || 0;
  probe.remove();
  return top;
};

export const BottomSheetMenu = (props: MenuElementProps) => {
  const sheetRef = useRef<BottomSheetRef>(null);
  const { isOpen, onOpen, onClose, header, ...other } = props;

  return (
    <BottomSheet
      onClick={(e) => {
        if (e.target instanceof Element) {
          const isBackdrop = e.target.getAttribute("data-rsbs-backdrop");
          if (isBackdrop) {
            onClose();
            return e.stopPropagation();
          }

          const isCloseOnClickOption =
            e.target.getAttribute("id") == "closeOnClickOption" ||
            e.target.closest("#closeOnClickOption");

          if (isCloseOnClickOption) return onClose();
        }
      }}
      ref={sheetRef}
      open={isOpen}
      // no focus trap: it swallowed every click outside the sheet, so the
      // notification a sheet's option shows could not be tapped away
      initialFocusRef={false}
      // close right away: delaying it froze the drag-to-close animation at the end
      onDismiss={onClose}
      header={header}
      // as tall as its content, but never up under the status bar: a long list (the
      // track suggestions) stops below it and scrolls
      snapPoints={({ minHeight, maxHeight }) =>
        Math.min(minHeight, maxHeight - safeAreaTop() - TOP_GAP)
      }
    >
      {other.children}
    </BottomSheet>
  );
};
