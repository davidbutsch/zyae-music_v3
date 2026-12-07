import { env } from "@/config";
import { postGoogleSession } from "../api";

declare global {
  interface Window {
    google?: any;
  }
}

// Google is the only way to sign in, so every log in / sign up button opens its popup directly.
const GOOGLE_SCRIPT_URL = "https://accounts.google.com/gsi/client";

let tokenClient: any;
let loading: Promise<void> | undefined;

const handleToken = async (response: any) => {
  if (response.error || !response.access_token) return;
  try {
    await postGoogleSession(response.access_token);
    // reload so the app picks up the new session
    window.location.reload();
  } catch (err) {
    console.error("Google sign-in failed", err);
  }
};

// Loads Google's script ahead of time: the popup has to open straight from the click,
// or browsers block it.
export const prepareGoogleSignIn = () =>
  (loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = GOOGLE_SCRIPT_URL;
    script.async = true;
    script.onload = () => {
      tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: env.GOOGLE_CLIENT_ID,
        scope: "openid email profile",
        callback: handleToken,
      });
      resolve();
    };
    script.onerror = () => {
      loading = undefined;
      reject();
    };
    document.head.appendChild(script);
  }));

export const signInWithGoogle = () => {
  if (tokenClient) return tokenClient.requestAccessToken();
  // not ready yet (rare): load, then try; the browser may block this popup
  prepareGoogleSignIn().then(() => tokenClient.requestAccessToken());
};
