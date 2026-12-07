import { Dialog } from "@mui/material";
import { MenuElementProps } from "../types";

export const PopupMenu = (props: MenuElementProps) => {
  const { isOpen, onOpen, onClose, header, ...other } = props;

  return (
    <Dialog
      open={isOpen}
      onClose={onClose}
      onClick={(e) => {
        if (
          e.target instanceof Element &&
          e.target.closest("#closeOnClickOption")
        )
          onClose();
      }}
      fullWidth
      PaperProps={{
        sx: {
          p: 2,
        },
      }}
    >
      {header}
      {other.children}
    </Dialog>
  );
};
