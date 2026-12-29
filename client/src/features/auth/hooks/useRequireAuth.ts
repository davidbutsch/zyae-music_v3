import { useAppSelector } from "@/hooks";
import { useNotification } from "@/providers";

import { signInWithGoogle } from "../helpers/googleSignIn";

/**
 * For actions that need an account (saving, following, adding to playlists,
 * downloading). `requireAuth(action)` gives back the action, run only when signed in;
 * signed out, it shows the notification bar with a button to log in instead.
 */
export const useRequireAuth = () => {
  const signedIn = useAppSelector((state) => Boolean(state.user));
  const { setNotification } = useNotification();

  const promptSignIn = () =>
    setNotification({
      message: "Log in to do that",
      icon: "fi-rr-lock",
      action: { label: "Log in", onClick: signInWithGoogle },
    });

  const requireAuth =
    <Args extends unknown[], Result>(action: (...args: Args) => Result) =>
    (...args: Args): Result | undefined => {
      if (!signedIn) {
        promptSignIn();
        return undefined;
      }
      return action(...args);
    };

  return { signedIn, requireAuth, promptSignIn };
};
