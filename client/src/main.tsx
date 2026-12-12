import "./main.css";

import App from "./App.tsx";
import ReactDOM from "react-dom/client";

// The service worker keeps the app on this device, so it opens offline (see
// public/sw.js). The files this page loaded before the worker was in charge of it
// (the first visit) are handed over to be kept too: the build's, the app's own
// stylesheets and icons, and the fonts and icons from their CDNs.
const KEPT_HOSTS = [
  window.location.host,
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "cdn-uicons.flaticon.com",
];
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", async () => {
    try {
      await navigator.serviceWorker.register("/sw.js");
      const registration = await navigator.serviceWorker.ready;
      const loaded = [
        ...performance.getEntriesByType("resource").map((entry) => entry.name),
        ...[...document.querySelectorAll<HTMLLinkElement>("link[href]")]
          .filter((link) => /manifest|icon|stylesheet/.test(link.rel))
          .map((link) => link.href),
      ];
      const urls = [...new Set(loaded)].filter((href) => {
        const url = new URL(href);
        return (
          KEPT_HOSTS.includes(url.host) &&
          !url.pathname.startsWith("/api/") &&
          !url.pathname.startsWith("/@")
        );
      });
      registration.active?.postMessage({ type: "keep", urls });
    } catch (err) {
      console.log(err);
    }
  });
}

if ("scrollRestoration" in window.history) {
  window.history.scrollRestoration = "manual";
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  // <React.StrictMode>
  <App />
  // </React.StrictMode>
);
