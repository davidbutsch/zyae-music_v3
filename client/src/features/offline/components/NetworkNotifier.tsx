import { useEffect, useRef } from "react";

import { useNotification } from "@/providers";
import { useOffline } from "../hooks";

/** Says when the app goes offline, and when it is back. */
export const NetworkNotifier = () => {
  const offline = useOffline();
  const { setNotification } = useNotification();
  const first = useRef(true);

  useEffect(() => {
    // opened offline: the home page says so itself
    if (first.current) {
      first.current = false;
      return;
    }
    setNotification(
      offline
        ? { message: "You're offline: downloads still play", icon: "fi-rr-wifi-slash" }
        : { message: "Back online", icon: "fi-rr-wifi" }
    );
  }, [offline]);

  return null;
};
