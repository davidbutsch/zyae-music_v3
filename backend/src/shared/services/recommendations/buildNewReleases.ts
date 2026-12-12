import { AlbumCard, TasteProfile } from "@/types";
import { getArtistInfo, getNewReleases } from "./ytSources";

import { getThumbnail } from "@/utils";

const ARTISTS_CHECKED = 10;
const MAX_RELEASES = 20;

/**
 * New albums and singles from artists the user likes: this year's releases by their
 * top artists, and YouTube Music's new releases by any artist they like (also
 * related ones). YouTube Music only gives release years, so the order comes from
 * when each release was first noticed here, newest first, then from how much the
 * user likes the artist.
 */
export const buildNewReleases = async (profile: TasteProfile) => {
  const now = new Date();
  // early in the year, last year's releases still count as new
  const minYear = now.getFullYear() - (now.getMonth() < 2 ? 1 : 0);
  const weight = new Map(profile.artists.map((artist) => [artist.id, artist.weight]));

  type Artist = { id: string; name: string };
  const found = new Map<string, { card: AlbumCard; weight: number; artists: Artist[] }>();
  const add = (card: AlbumCard, cardWeight: number, artists: Artist[]) => {
    if (!found.has(card.id) || found.get(card.id)!.weight < cardWeight)
      found.set(card.id, { card, weight: cardWeight, artists });
  };
  const thumbnails = (list: any[]) => [
    getThumbnail(list[0], 226),
    getThumbnail(list[0], 544),
  ];

  for (const artist of profile.artists.slice(0, ARTISTS_CHECKED)) {
    const info = await getArtistInfo(artist.id);
    info?.releases
      .filter((release) => parseInt(release.year || "0") >= minYear)
      .forEach((release, i) =>
        add(
          {
            id: release.id,
            title: release.title,
            thumbnails: thumbnails(release.thumbnails),
            sub: `${release.type} • ${info.name}`,
            year: release.year,
            type: release.type,
            isExplicit: release.isExplicit,
          },
          // newest of the artist's releases first
          artist.weight - i * 0.01,
          [{ id: artist.id, name: info.name }]
        )
      );
  }

  for (const release of await getNewReleases()) {
    // by an artist taken out of the user's taste
    if ((release.artists || []).some((artist: any) => (weight.get(artist.id) || 0) <= -1))
      continue;
    const artistWeight = Math.max(
      0,
      ...(release.artists || []).map((artist: any) => weight.get(artist.id) || 0)
    );
    if (artistWeight < 0.1 || !release.browseId || !release.thumbnails?.length)
      continue;
    add(
      {
        id: release.browseId,
        title: release.title,
        thumbnails: thumbnails(release.thumbnails),
        sub: `${release.type || "Album"} • ${(release.artists || [])
          .map((artist: any) => artist.name)
          .join(", ")}`,
        type: release.type == "Single" ? "Single" : "Album",
        isExplicit: release.isExplicit,
      },
      // out this week or so: ahead of older releases by better liked artists
      artistWeight + 0.5,
      (release.artists || []).filter((artist: any) => artist?.id && artist?.name)
    );
  }

  const seen = new Map(
    (profile.releasesSeen || []).map((entry) => [entry.id, new Date(entry.at)])
  );
  for (const id of found.keys()) if (!seen.has(id)) seen.set(id, now);

  const day = (id: string) => Math.floor(seen.get(id)!.getTime() / 86400000);
  const top = [...found.values()]
    .sort((a, b) => day(b.card.id) - day(a.card.id) || b.weight - a.weight)
    .slice(0, MAX_RELEASES);
  const cards = top.map((entry) => entry.card);

  const yearAgo = now.getTime() - 365 * 86400000;
  return {
    cards,
    /** the same releases with their artists, for the New Releases mix */
    releases: top.map((entry) => ({ card: entry.card, artists: entry.artists })),
    releasesSeen: [...seen]
      .filter(([, at]) => at.getTime() > yearAgo)
      .map(([id, at]) => ({ id, at })),
  };
};
