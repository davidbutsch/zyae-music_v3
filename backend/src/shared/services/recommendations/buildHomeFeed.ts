import {
  GenericCard,
  HomeFeed,
  HomeRadio,
  HomeSection,
  HomeSectionPlan,
  PlaylistCard,
  TasteProfile,
} from "@/types";
import { GenreModel, PlaylistModel, TasteProfileModel, UserModel } from "@/models";
import { discoverCards } from "./refreshDiscovery";
import { followedMoods } from "./refreshMoods";
import { isRebuilding, rebuildRecommendations } from "./rebuildRecommendations";

import { Types } from "mongoose";
import { refreshNewReleases } from "./refreshNewReleases";
import { buildHomeLayout } from "./buildHomeLayout";
import { radioArtists } from "./startRadio";
import { withPlaylistDetails } from "../playlists";
import { Logger } from "@/loaders";
import { TRENDING_VIDEOS_ID, getTrendingVideos } from "./trendingVideos";

const HOUR = 60 * 60 * 1000;
/** new releases are looked up again after this */
const FEED_TTL = 3 * HOUR;
/** the profile is rebuilt in the background after this, even without new listens */
const PROFILE_TTL = 24 * HOUR;

/**
 * The slow part of the feed: a few dozen YouTube Music lookups. The New Releases mix
 * is remade from them in the background (when they changed), not waited for.
 */
const buildSlowSections = async (profile: TasteProfile) => {
  const { feed } = await refreshNewReleases(profile);
  return feed;
};

/** The radios on the page, as it shows them: cover, main artists, first songs. */
const loadRadios = async (plan: HomeSectionPlan[]) => {
  const ids = plan.flatMap((section) =>
    section.type == "radio" ? [section.playlistId] : []
  );
  if (!ids.length) return new Map<string, HomeRadio>();

  const playlists = await PlaylistModel.find({ _id: { $in: ids } })
    .select({
      title: 1,
      id: 1,
      thumbnails: 1,
      palette: 1,
      trackCount: 1,
      tracks: 1,
      radio: 1,
    })
    .lean();
  return new Map(
    playlists.map((playlist): [string, HomeRadio] => [
      playlist.id,
      {
        id: playlist.id,
        title: playlist.title,
        thumbnails: playlist.thumbnails,
        palette: playlist.palette,
        trackCount: playlist.trackCount,
        artists: radioArtists(playlist.tracks),
        tracks: playlist.tracks.slice(0, 3),
        seed: playlist.tracks.find((track) => track.id == playlist.radio?.seedId),
      },
    ])
  );
};

const layingOut = new Set<string>();

const refreshingFeeds = new Set<string>();

/**
 * The signed-in home page. Mixes and recently played items are read fresh each
 * time; new releases are kept for a few hours and refreshed in the background once
 * older. The sections after the mixes and "Jump back in" (radios, new releases) come
 * in the order laid out for the day with the profile (buildHomeLayout). A user with no profile yet gets one started, and the feed
 * says so (`building`) so the page can ask again.
 */
export const buildHomeFeed = async (
  userId: Types.ObjectId | string
): Promise<HomeFeed> => {
  const [user, profile] = await Promise.all([
    UserModel.findById(userId).lean(),
    TasteProfileModel.findOne({ userId }).lean(),
  ]);

  const recent: GenericCard[] = (user?.saved || [])
    .filter((item) => item.lastPlayedAt)
    .sort(
      (a, b) =>
        new Date(b.lastPlayedAt!).getTime() - new Date(a.lastPlayedAt!).getTime()
    )
    .slice(0, 10);
  const jumpBackIn = await withPlaylistDetails(recent);

  // the profile has no seeds when nothing was played, liked or saved
  const needsOnboarding =
    !profile?.seeds.length &&
    !(user?.saved || []).some((item) => item.type == "artist");

  if (!profile) {
    rebuildRecommendations(userId);
    return { building: true, needsOnboarding, mixes: [], jumpBackIn, sections: [] };
  }

  if (Date.now() - new Date(profile.builtAt).getTime() > PROFILE_TTL)
    rebuildRecommendations(userId);

  // the mixes (artist and genre, the most relevant first), and the New Releases mix
  // (shown with the new releases)
  const releasesMix = profile.releasesMix?.active ? profile.releasesMix : undefined;
  const slots = [...profile.mixes, ...(profile.genreMixes || [])]
    .filter((slot) => slot.active)
    .sort((a, b) => (b.relevance || 0) - (a.relevance || 0));
  const playlists = await PlaylistModel.find({
    _id: {
      $in: [...slots, ...(releasesMix ? [releasesMix] : [])].map((slot) => slot.playlistId),
    },
  })
    .select({ tracks: 0 })
    .lean();
  // the mix's name is on its cover; under it go its artists
  const mixCard = (slot: { playlistId: string; artists?: string[] }) => {
    const playlist = playlists.find((p) => p.id == slot.playlistId);
    if (!playlist) return [];
    const card: PlaylistCard = {
      id: playlist.id,
      title: playlist.title,
      thumbnails: playlist.thumbnails,
      author: playlist.author.name,
      sub: slot.artists?.length ? slot.artists.join(", ") : "Made for you",
    };
    return [card];
  };
  const mixes = slots.flatMap(mixCard);
  const releasesCard = releasesMix ? mixCard(releasesMix)[0] : undefined;

  let feed = profile.feed;
  const key = String(userId);
  if (!feed) feed = await buildSlowSections(profile);
  else if (
    Date.now() - new Date(feed.builtAt).getTime() > FEED_TTL &&
    !refreshingFeeds.has(key)
  ) {
    refreshingFeeds.add(key);
    buildSlowSections(profile)
      .catch(() => {})
      .finally(() => refreshingFeeds.delete(key));
  }

  // profiles from before home layouts get theirs now, shown on a later visit
  if (!profile.home && !layingOut.has(key)) {
    layingOut.add(key);
    buildHomeLayout(profile)
      .catch(() => {})
      .finally(() => layingOut.delete(key));
  }

  const plan: HomeSectionPlan[] = profile.home?.sections || [
    { type: "newReleases" },
  ];
  // layouts from before trending videos were a section get them at the end
  if (!plan.some((section) => section.type == "trendingVideos"))
    plan.push({ type: "trendingVideos" });

  // the Discover sections' cards, by genre, and the genres' params (for their pages)
  const discoverGenres = plan.flatMap((section) =>
    section.type == "discover" ? [section.genre] : []
  );
  const [discover, genrePages] = await Promise.all([
    Promise.all(
      (profile.discover || [])
        .filter((set) => discoverGenres.includes(set.genre))
        .map(async (set): Promise<[string, GenericCard[]]> => [set.genre, await discoverCards(set)])
    ).then((entries) => new Map(entries)),
    GenreModel.find({ title: { $in: discoverGenres } })
      .select({ title: 1, params: 1 })
      .lean(),
  ]);
  // the favourite moods' mixes (those that are not favourites any more are left out)
  // switched off for now: no mood sections, even in layouts built earlier
  const moodSlots: ReturnType<typeof followedMoods> = [];
  const moodPlaylists = await PlaylistModel.find({
    _id: { $in: moodSlots.flatMap((slot) => slot.mixes.map((mix) => mix.playlistId)) },
  })
    .select({ id: 1, title: 1, thumbnails: 1, author: 1 })
    .lean();

  const [radios, trendingVideos] = await Promise.all([
    loadRadios(plan),
    // the page does without them when YouTube Music does not answer
    getTrendingVideos().catch((err) => {
      Logger.error(`Trending videos failed: ${err}`);
      return [];
    }),
  ]);
  const sections = plan.flatMap((section): HomeSection[] => {
    if (section.type == "discover") {
      const items = discover.get(section.genre) || [];
      const params = genrePages.find((genre) => genre.title == section.genre)?.params;
      return items.length && params
        ? [{ type: "discover", title: `Discover ${section.genre}`, params, items }]
        : [];
    }
    if (section.type == "mood") {
      const slot = moodSlots.find((slot) => slot.params == section.params);
      const playlists = (slot?.mixes || []).flatMap((mix): PlaylistCard[] => {
        const playlist = moodPlaylists.find((playlist) => playlist.id == mix.playlistId);
        return playlist
          ? [
              {
                id: playlist.id,
                title: playlist.title,
                thumbnails: playlist.thumbnails,
                author: playlist.author.name,
                sub: mix.artists.join(", "),
              },
            ]
          : [];
      });
      return slot && playlists.length
        ? [{ type: "mood", title: slot.title, params: slot.params, playlists }]
        : [];
    }
    if (section.type == "radio") {
      const radio = radios.get(section.playlistId);
      return radio ? [{ type: "radio", radio }] : [];
    }
    if (section.type == "trendingVideos")
      return trendingVideos.length
        ? [
            {
              type: "videos",
              title: "Trending videos",
              playlistId: TRENDING_VIDEOS_ID,
              tracks: trendingVideos,
            },
          ]
        : [];
    return feed!.newReleases.length
      ? [
          {
            type: "albums",
            title: "New releases for you",
            albums: feed!.newReleases,
            playlist: releasesCard,
          },
        ]
      : [];
  });

  return {
    building: isRebuilding(userId) && !mixes.length,
    needsOnboarding,
    mixes,
    jumpBackIn,
    sections,
  };
};
