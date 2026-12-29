import { Logger } from "@/loaders/logger";
import { ytMusic } from "@/loaders/ytmusicapi";

import { PlaylistModel } from "@/models";
import { getThumbnail } from "@/utils";
import { toTrack } from "./recommendations/ytSources";

/**
 * Link previews (iMessage, WhatsApp, Discord, Slack, ...): their fetchers read Open Graph
 * tags from the page's HTML and never run its script, so for album, artist, playlist
 * and track links the server writes the item's cover, title and kind into index.html.
 */

const SITE_NAME = "Zyae Music";
const DEFAULT_DESCRIPTION = "Listen to music free with Zyae Music";

/** previews of the same link are fetched again and again (each person it is sent to) */
const CACHE_MS = 60 * 60 * 1000;
const CACHE_MAX = 500;
/** fetchers give up after a few seconds: better a plain preview than none */
const LOOKUP_TIMEOUT_MS = 8000;

const PREVIEW_AGENTS =
  /facebookexternalhit|facebot|twitterbot|slackbot|discordbot|whatsapp|telegrambot|linkedinbot|skypeuripreview|embedly|pinterest|redditbot|applebot|googlebot|bingbot|snapchat|vkshare|mastodon|bluesky|iframely|preview/i;

export const isPreviewAgent = (userAgent?: string) =>
  !!userAgent && PREVIEW_AGENTS.test(userAgent);

type Preview = {
  title: string;
  description: string;
  image?: string;
  /** og:type */
  type: string;
};

const cache = new Map<string, { at: number; preview: Preview | null }>();

const ID = /^[\w-]{1,128}$/;

const join = (...parts: (string | undefined | null)[]) =>
  parts.filter((part) => part && `${part}`.trim()).join(" · ");

const artistNames = (artists?: { name: string }[]) =>
  (artists || []).map((artist) => artist.name).join(", ");

/** the largest of YouTube's thumbnails, asked for square at a size previews show well */
const ytImage = (thumbnails?: { url: string }[]) => {
  const largest = thumbnails?.[thumbnails.length - 1];
  return largest ? getThumbnail(largest as any, 600).url : undefined;
};

/** the app's own playlists (mixes, radios) are by "Zyae Music": the site's name already says so */
const author = (name?: string) => (name && name != SITE_NAME ? name : undefined);

const capitalize = (text?: string) =>
  text ? text.charAt(0).toUpperCase() + text.slice(1) : undefined;

const albumPreview = async (id: string): Promise<Preview> => {
  const album = await ytMusic.getAlbum(id);
  const artists = artistNames(album.artists);
  return {
    title: join(album.title, artists),
    description: join(capitalize(album.type) || "Album", artists, album.year),
    image: ytImage(album.thumbnails),
    type: "music.album",
  };
};

const artistPreview = async (id: string): Promise<Preview> => {
  const artist = await ytMusic.getArtist(id);
  return {
    title: artist.name,
    description: join("Artist", artist.views || artist.subscribers),
    image: ytImage(artist.thumbnails),
    type: "profile",
  };
};

const playlistPreview = async (id: string): Promise<Preview | null> => {
  if (id.length == 24) {
    const playlist = await PlaylistModel.findById(id, {
      title: 1,
      author: 1,
      trackCount: 1,
      thumbnails: 1,
      permissions: 1,
    }).lean();
    // a private playlist's name is not given away to whoever has the link
    if (!playlist || !playlist.permissions?.default?.includes("view"))
      return null;
    return {
      title: join(playlist.title, author(playlist.author?.name)),
      description: join(
        "Playlist",
        author(playlist.author?.name),
        playlist.trackCount ? `${playlist.trackCount} tracks` : undefined
      ),
      // the generated covers are served by this server, as paths
      image: playlist.thumbnails?.[playlist.thumbnails.length - 1]?.url,
      type: "music.playlist",
    };
  }
  const playlist = await ytMusic.getPlaylist(id);
  return {
    title: join(playlist.title, author(playlist.author?.name)),
    description: join(
      "Playlist",
      author(playlist.author?.name),
      playlist.trackCount ? `${playlist.trackCount} tracks` : undefined
    ),
    image: ytImage(playlist.thumbnails),
    type: "music.playlist",
  };
};

const trackPreview = async (id: string): Promise<Preview | null> => {
  const watch = await ytMusic.getWatchlist(id);
  const tracks: any[] = watch?.tracks || [];
  const track = toTrack(tracks.find((item) => item?.videoId == id) || tracks[0]);
  if (!track) return null;
  const artists = artistNames(track.artists);
  return {
    title: join(track.title, artists),
    description: join("Track", artists, track.album?.title),
    // the largest: the square art at the player's size, or a music video's still
    image: track.thumbnails[track.thumbnails.length - 1]?.url,
    type: "music.song",
  };
};

const lookups: Record<string, (id: string) => Promise<Preview | null>> = {
  album: albumPreview,
  artist: artistPreview,
  playlist: playlistPreview,
  track: trackPreview,
};

/** The page's item (`/album/:id`, `/artist/:id/...`, `/playlist/:id`, `/track/:id`), or null. */
const findPreview = async (path: string): Promise<Preview | null> => {
  const [, kind, id] = path.split("/");
  const lookup = lookups[kind];
  if (!lookup || !id || !ID.test(id)) return null;

  const key = `${kind}/${id}`;
  const cached = cache.get(key);
  if (cached && Date.now() - cached.at < CACHE_MS) return cached.preview;

  let timer: NodeJS.Timeout | undefined;
  try {
    const preview = await Promise.race([
      lookup(id),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), LOOKUP_TIMEOUT_MS);
      }),
    ]);
    if (preview) {
      if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
      cache.set(key, { at: Date.now(), preview });
    }
    return preview;
  } catch (err) {
    Logger.warn(`share preview for ${key} failed: ${err}`);
    // remembered briefly, so a bad link does not ask YouTube Music on every fetch
    cache.set(key, { at: Date.now() - CACHE_MS + 5 * 60 * 1000, preview: null });
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const escape = (text: string) =>
  text
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/**
 * index.html with the link's preview tags: the item's when the path names one, the
 * site's otherwise. `origin` makes the URLs absolute, as previews require.
 */
export const withSharePreview = async (
  html: string,
  path: string,
  origin: string
) => {
  const preview = await findPreview(path);
  const absolute = (url: string) => (url.startsWith("/") ? origin + url : url);

  const title = preview?.title || SITE_NAME;
  const description = preview?.description || DEFAULT_DESCRIPTION;
  const image = absolute(preview?.image || "/splash_screens/logo.png");

  const tags = [
    ["og:site_name", SITE_NAME],
    ["og:type", preview?.type || "website"],
    ["og:title", title],
    ["og:description", description],
    ["og:url", origin + path],
    ["og:image", image],
  ]
    .map(([property, content]) => `<meta property="${property}" content="${escape(content)}" />`)
    .concat([
      `<meta name="twitter:card" content="${preview?.image ? "summary_large_image" : "summary"}" />`,
      `<meta name="twitter:title" content="${escape(title)}" />`,
      `<meta name="twitter:image" content="${escape(image)}" />`,
    ])
    .join("\n  ");

  return html
    .replace(
      /<title>[^<]*<\/title>/,
      `<title>${escape(preview ? `${preview.title} | ${SITE_NAME}` : SITE_NAME)}</title>`
    )
    .replace(
      /<meta name="description"[^>]*>/,
      `<meta name="description" content="${escape(description)}" />`
    )
    .replace("</head>", `  ${tags}\n</head>`);
};
