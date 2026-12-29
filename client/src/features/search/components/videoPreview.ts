import { env } from "@/config";
import { Track } from "@/features/tracks";

/**
 * A few silent seconds of a music video (made by the server, from past its intro), for
 * its card's preview. The browser keeps them for a week.
 */
export const previewSrc = (video: Track) =>
  `${env.API_URL}/tracks/${video.id}/preview${
    video.duration ? `?duration=${encodeURIComponent(video.duration)}` : ""
  }`;

const fetched = new Set<string>();
let chain: Promise<unknown> = Promise.resolve();

/**
 * Fetches previews ahead of a hover, so they play at once: one after the other (the
 * server makes each, a few seconds when it has no copy yet), each only once.
 */
export const prefetchPreviews = (videos: Track[]) => {
  for (const video of videos) {
    if (fetched.has(video.id)) continue;
    fetched.add(video.id);
    chain = chain.then(() =>
      fetch(previewSrc(video), { priority: "low" } as RequestInit)
        .then((res) => res.blob())
        .catch(() => fetched.delete(video.id))
    );
  }
};
