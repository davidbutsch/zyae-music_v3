// Which YouTube client yt-dlp asks for the streams.
//
// yt-dlp's default clients are tv_samsung and visionos. tv_samsung is served a
// pre-roll ad on nearly every request, and its stream only becomes downloadable
// once the ad would have finished, so yt-dlp sleeps for it ("Sleeping 15.00 seconds
// as required by the site"): 6 to 30 s, more than everything else put together.
// visionos was never served one in testing, needs no JavaScript challenge solving and
// offers the same m4a audio and H.264 video. Its https stream URLs are refused (403)
// now and then, so a fresh attempt follows, and yt-dlp's defaults remain the last
// resort: slow, but they work.

/** visionos only, without the HLS manifests (one request fewer) */
export const FAST_CLIENT = [
  "--extractor-args",
  "youtube:player_client=visionos;skip=hls",
];
/** visionos only, HLS manifests included: slower to download, never refused */
export const FAST_CLIENT_HLS = [
  "--extractor-args",
  "youtube:player_client=visionos",
];
/** yt-dlp's default clients (and their ad waits) */
export const DEFAULT_CLIENTS: string[] = [];
