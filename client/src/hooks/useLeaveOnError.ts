import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

import { useNotification } from "@/providers";

/**
 * A page whose data could not be loaded (an artist, playlist or album YouTube Music
 * would not give) does not sit on its loading bubbles: it goes back to where the user
 * came from (or home, when there is nowhere to go back to) and says what went wrong.
 */
export const useLeaveOnError = (isError: boolean, message: string) => {
  const navigate = useNavigate();
  const { setNotification } = useNotification();

  useEffect(() => {
    if (!isError) return;
    setNotification({ message, icon: "fi-rr-exclamation" });
    if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
    else navigate("/", { replace: true });
  }, [isError]);
};
