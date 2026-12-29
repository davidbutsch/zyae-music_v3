import config from "@/config";
import fs from "fs";

/** where covers are kept: in the media volume, next to the audio */
export const coversDir = () => `${config.mediaPath}/covers`;

/** file names: covers start "<id>-", banners (the page's art) "<id>~banner-" */
const prefix = (playlistId: string, banner?: boolean) =>
  banner ? `${playlistId}~banner-` : `${playlistId}-`;

const save = async (start: string, image: Buffer, ext: string) => {
  const dir = coversDir();
  await fs.promises.mkdir(dir, { recursive: true });

  const name = `${start}${Date.now().toString(36)}.${ext}`;
  const tmp = `${dir}/.${name}.tmp`;
  await fs.promises.writeFile(tmp, image);
  await fs.promises.rename(tmp, `${dir}/${name}`);

  for (const old of await fs.promises.readdir(dir))
    if (old.startsWith(start) && old !== name)
      await fs.promises.rm(`${dir}/${old}`, { force: true });

  return `/api/covers/${name}`;
};

/**
 * Saves a generated cover and returns its URL (served from /api/covers). Each version
 * gets a new name, so browsers and lock screens show a new cover right away; the
 * playlist's older covers are deleted.
 */
export const saveCover = (playlistId: string, png: Buffer) =>
  save(prefix(playlistId), png, "png");

/**
 * Saves a playlist's banner (a JPEG: the art across the top of its page on phones)
 * and returns its URL; its older banners are deleted. `version` (how it was drawn)
 * goes in its name: see bannerVersion.
 */
export const saveBanner = (playlistId: string, jpeg: Buffer, version: string) =>
  save(`${prefix(playlistId, true)}${version}-`, jpeg, "jpg").then(async (url) => {
    // the older banners (of any version)
    const dir = coversDir();
    const name = url.slice(url.lastIndexOf("/") + 1);
    for (const old of await fs.promises.readdir(dir))
      if (old.startsWith(prefix(playlistId, true)) && old !== name)
        await fs.promises.rm(`${dir}/${old}`, { force: true });
    return url;
  });

/** How a banner was drawn, from its URL ("<id>~banner-<version>-<time>.jpg"). */
export const bannerVersion = (url?: string) =>
  url?.match(/~banner-([^-]+)-[^-]+\.jpg$/)?.[1];

/** Deletes a playlist's generated covers and banners (it went back to plain album art). */
export const removeCovers = async (playlistId: string) => {
  const dir = coversDir();
  if (!fs.existsSync(dir)) return;
  for (const old of await fs.promises.readdir(dir))
    if (old.startsWith(prefix(playlistId)) || old.startsWith(prefix(playlistId, true)))
      await fs.promises.rm(`${dir}/${old}`, { force: true });
};
