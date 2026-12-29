// react-spring-bottom-sheet (the menus' drawer) imports @juggle/resize-observer, a
// ponyfill that never uses the browser's own ResizeObserver: while a drawer animates it
// checks each observed element every frame with getBoundingClientRect, forcing a layout
// of the whole page each time. Behind a long list of tracks, that was most of the lag
// when a drawer opened. vite.config.ts points the drawer's import here instead.
//
// The drawer reads entry.borderBoxSize[0] (Safari 15.4+, Chrome 84+): an older browser
// without it keeps the ponyfill.
import {
  ResizeObserver as Ponyfill,
  ResizeObserverEntry as PonyfillEntry,
} from "@juggle/resize-observer/lib/exports/resize-observer.js";

const native =
  typeof window !== "undefined" &&
  "ResizeObserver" in window &&
  "ResizeObserverEntry" in window &&
  "borderBoxSize" in window.ResizeObserverEntry.prototype;

export const ResizeObserver = (
  native ? window.ResizeObserver : Ponyfill
) as typeof window.ResizeObserver;
export const ResizeObserverEntry = (
  native ? window.ResizeObserverEntry : PonyfillEntry
) as typeof window.ResizeObserverEntry;
