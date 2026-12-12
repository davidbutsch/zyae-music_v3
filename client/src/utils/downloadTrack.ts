import { env } from "@/config";

type DownloadableTrack = {
  id: string;
  title: string;
  artists?: { name: string }[];
};

// iOS home-screen PWAs open window.open() links in a blank in-app sheet and
// the file lands there with an unusable flow, so there we fetch the audio and
// hand it to the native share sheet instead ("Save to Files" etc.).
const isIosStandalone = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) &&
  (window.navigator as Navigator & { standalone?: boolean }).standalone ===
    true;

export const downloadTrack = async (track?: DownloadableTrack) => {
  if (!track) return;
  const url = `${env.API_URL}/tracks/${track.id}/download`;

  if (isIosStandalone() && navigator.canShare) {
    try {
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const blob = await res.blob();
      const name = [track.artists?.map((a) => a.name).join(", "), track.title]
        .filter(Boolean)
        .join(" - ")
        .replace(/[\\/:*?"<>|]/g, "");
      const file = new File([blob], `${name || track.id}.m4a`, {
        type: blob.type || "audio/mp4",
      });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
    } catch (err) {
      // user dismissed the share sheet
      if (err instanceof DOMException && err.name === "AbortError") return;
      console.log(err);
    }
  }

  window.open(url);
};
