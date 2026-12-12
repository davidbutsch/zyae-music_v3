import { env } from "@/config";

// Whether the server can be reached. The browser's own online flag misses a server
// that is down, or a connection that only looks connected, so requests that fail
// without an answer count too; any answer means the app is back online. While
// offline, the server is asked again every so often.

const PING_MS = 15 * 1000;

let offline = !navigator.onLine;
const listeners = new Set<() => void>();
let ping: ReturnType<typeof setInterval> | undefined;

const checkServer = () =>
  fetch(`${env.API_URL}/ping`, { method: "HEAD", cache: "no-store" })
    // any answer, even a 404, is the server
    .then(() => setOffline(false))
    .catch(() => {});

export const setOffline = (value: boolean) => {
  if (value == offline) return;
  offline = value;
  clearInterval(ping);
  if (offline) ping = setInterval(checkServer, PING_MS);
  listeners.forEach((listener) => listener());
};

export const isOffline = () => offline;

export const subscribeNetwork = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** an error from a request the server never answered */
export const isNetworkError = (err: unknown) =>
  !!err &&
  typeof err == "object" &&
  // axios: no response; fetch: a TypeError
  (("isAxiosError" in err &&
    !(err as { response?: unknown }).response &&
    (err as { code?: string }).code != "ERR_CANCELED") ||
    err instanceof TypeError);

window.addEventListener("offline", () => setOffline(true));
window.addEventListener("online", checkServer);
if (offline) ping = setInterval(checkServer, PING_MS);
