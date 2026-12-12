import config from "@/config";
import fs from "fs";

/** where covers are kept: in the media volume, next to the audio */
export const coversDir = () => `${config.mediaPath}/covers`;

/**
 * Saves a generated cover and returns its URL (served from /api/covers). Each version
 * gets a new name, so browsers and lock screens show a new cover right away; the
 * playlist's older covers are deleted.
 */
export const saveCover = async (playlistId: string, png: Buffer) => {
  const dir = coversDir();
  await fs.promises.mkdir(dir, { recursive: true });

  const name = `${playlistId}-${Date.now().toString(36)}.png`;
  const tmp = `${dir}/.${name}.tmp`;
  await fs.promises.writeFile(tmp, png);
  await fs.promises.rename(tmp, `${dir}/${name}`);

  for (const old of await fs.promises.readdir(dir))
    if (old.startsWith(`${playlistId}-`) && old !== name)
      await fs.promises.rm(`${dir}/${old}`, { force: true });

  return `/api/covers/${name}`;
};

/** Deletes a playlist's generated covers (it went back to plain album art). */
export const removeCovers = async (playlistId: string) => {
  const dir = coversDir();
  if (!fs.existsSync(dir)) return;
  for (const old of await fs.promises.readdir(dir))
    if (old.startsWith(`${playlistId}-`))
      await fs.promises.rm(`${dir}/${old}`, { force: true });
};
