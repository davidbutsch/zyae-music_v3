import { Button, Stack, Typography, alpha, lighten } from "@mui/material";
import { ReactNode, createContext, useContext, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { Toaster, toast } from "sonner";

import { FontIcon } from "@/components";
// the module itself, not the player feature: that imports this provider
import { closePlayer } from "@/features/player/openPlayer";
import { colors } from "@/styles";
import { TOAST_OFFSET_VAR } from "./toastOffset";

export type AppNotification = {
  message: string;
  thumbnail?: string;
  icon?: string;
  // a button on the toast, e.g. "Change" after saving a track
  action?: { label: string; onClick: () => void };
  // where clicking the toast itself (not its button) goes, e.g. the playlist a track
  // was added to
  link?: string;
};

// a press that moved further than this was a swipe (sonner dismissing), not a click
const CLICK_SLOP = 8;

/**
 * A toast's content, drawn here rather than by sonner so it looks like the rest of the
 * app: the app's background, and its glass pill buttons. Sonner still places, stacks,
 * times and swipes it away.
 */
const Toast = ({ id, notification }: { id: string | number; notification: AppNotification }) => {
  const { message, thumbnail, icon, action, link } = notification;
  const navigate = useNavigate();
  const pressedAt = useRef<{ x: number; y: number } | null>(null);

  return (
    <Stack
      onPointerDown={(e) => (pressedAt.current = { x: e.clientX, y: e.clientY })}
      onClick={
        link
          ? (e) => {
              const from = pressedAt.current;
              if (
                from &&
                Math.hypot(e.clientX - from.x, e.clientY - from.y) > CLICK_SLOP
              )
                return;
              // the page shows under the open player: minimize it
              closePlayer();
              navigate(link);
              toast.dismiss(id);
            }
          : undefined
      }
      // faded here rather than by sonner on its parent: see main.css
      className="app-toast"
      direction="row"
      alignItems="center"
      gap={1.5}
      sx={{
        // sonner sizes the toast (--width) on desktop and fills the width on phones
        width: { xs: "100%", sm: "var(--width)" },
        boxSizing: "border-box",
        minHeight: 52,
        py: 1,
        // a picture sits closer to the edge than an icon or plain text
        pl: thumbnail ? 1 : 2,
        pr: action ? 1 : 2,

        // the app's background, a little see-through, blurring the page behind it
        bgcolor: alpha(colors.bg, 0.72),
        backdropFilter: "blur(20px) saturate(1.4)",
        WebkitBackdropFilter: "blur(20px) saturate(1.4)",
        border: `1px solid ${lighten(colors.bg, 0.1)}`,
        borderRadius: "16px",
        boxShadow: `0 8px 24px ${alpha("#000", 0.4)}`,
        color: colors.text,
        cursor: link ? "pointer" : "default",
      }}
    >
      {thumbnail ? (
        <img
          src={thumbnail}
          alt=""
          style={{
            width: 36,
            height: 36,
            borderRadius: 6,
            objectFit: "cover",
            flexShrink: 0,
          }}
        />
      ) : (
        icon && <FontIcon icon={icon} size={18} sx={{ flexShrink: 0 }} />
      )}
      <Typography fontSize={14} sx={{ flex: 1, minWidth: 0 }}>
        {message}
      </Typography>
      {action && (
        <Button
          variant="translucent"
          size="small"
          onClick={(e) => {
            // the button's own action, not the toast's link
            e.stopPropagation();
            action.onClick();
            toast.dismiss(id);
          }}
          sx={{ flexShrink: 0, height: 28, px: 1.25, fontSize: 13 }}
        >
          {action.label}
        </Button>
      )}
    </Stack>
  );
};

const show = (notification: AppNotification) =>
  toast.custom((id) => <Toast id={id} notification={notification} />, {
    // a toast with something to do stays a little longer
    duration: notification.action ? 5000 : 3000,
  });

const clear = () => toast.dismiss();

const NotificationsContext = createContext<{
  setNotification: (notification: AppNotification) => void;
  clearNotification: () => void;
}>({
  setNotification: show,
  clearNotification: clear,
});

/** Toasts (sonner): `setNotification` shows one, `clearNotification` closes them all. */
export const useNotification = () => {
  return useContext(NotificationsContext);
};

export const NotificationsProvider = ({
  children,
}: {
  children: ReactNode;
}) => (
  <NotificationsContext.Provider
    value={{ setNotification: show, clearNotification: clear }}
  >
    <Toaster
      theme="dark"
      position="bottom-center"
      visibleToasts={3}
      // on phones, just above the bottom bar (mini player and tabs), or above the
      // home indicator while the player is open: set by BottomBar (TOAST_OFFSET_VAR),
      // and animated in main.css
      mobileOffset={{
        bottom: `var(${TOAST_OFFSET_VAR}, calc(env(safe-area-inset-bottom) + 8px))`,
      }}
    />
    {children}
  </NotificationsContext.Provider>
);
