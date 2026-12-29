import {
  GenericCard,
  HomeFeed,
  HomeRadio,
  HomeSection,
  HomeSectionPlan,
  PlaylistCard,
  TasteProfile,
} from "@/types";
import {
  GenreModel,
  ListenModel,
  PlaylistModel,
  TasteProfileModel,
  UserModel,
} from "@/models";
import { ARTIST_VIDEOS_SHOWN } from "./artistVideos";
import { discoverCards } from "./refreshDiscovery";
import { isRebuilding, rebuildRecommendations } from "./rebuildRecommendations";

import { Types } from "mongoose";
import { newReleasesDue, refreshNewReleases } from "./refreshNewReleases";
import { HOME_LAYOUT_VERSION, buildHomeLayout } from "./buildHomeLayout";
import { radioArtists } from "./startRadio";
import { withPlaylistDetails } from "../playlists";

const HOUR = 60 * 60 * 1000;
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

/** The radios on the page, as it shows them: cover, main artists, first tracks. */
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
    return {
      building: true,
      needsOnboarding,
      mixes: [],
      dailyMoods: [],
      jumpBackIn,
      sections: [],
    };
  }

  if (Date.now() - new Date(profile.builtAt).getTime() > PROFILE_TTL)
    rebuildRecommendations(userId);

  // the mixes (artist and genre, the most relevant first), and the New Releases mix
  // (shown with the new releases)
  const releasesMix = profile.releasesMix?.active ? profile.releasesMix : undefined;
  const dailyMoods = profile.dailyMoods?.moods || [];
  const slots = [...profile.mixes, ...(profile.genreMixes || [])]
    .filter((slot) => slot.active)
    .sort((a, b) => (b.relevance || 0) - (a.relevance || 0));
  const playlists = await PlaylistModel.find({
    _id: {
      $in: [...slots, ...(releasesMix ? [releasesMix] : []), ...dailyMoods].map(
        (slot) => slot.playlistId
      ),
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
  // a daily mood's cover is four of its albums: its name goes under it, then its artists
  const moodCards = dailyMoods.flatMap(mixCard);

  let feed = profile.feed;
  const key = String(userId);
  if (!feed) feed = await buildSlowSections(profile);
  // looked up again once a week, on Fridays (see lastReleaseDay)
  else if (newReleasesDue(profile) && !refreshingFeeds.has(key)) {
    refreshingFeeds.add(key);
    buildSlowSections(profile)
      .catch(() => {})
      .finally(() => refreshingFeeds.delete(key));
  }

  // profiles without a layout, or with one from before the current kinds of sections,
  // get a new one now, shown on a later visit
  if (
    (profile.home?.version || 0) < HOME_LAYOUT_VERSION &&
    !layingOut.has(key)
  ) {
    layingOut.add(key);
    buildHomeLayout(profile)
      .catch(() => {})
      .finally(() => layingOut.delete(key));
  }

  const plan: HomeSectionPlan[] = profile.home?.sections || [
    { type: "newReleases" },
  ];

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
  // the artists' videos the user has already played are not offered again
  const videoIds = plan.flatMap((section) =>
    section.type == "artistVideos" ? (section.tracks || []).map((track) => track.id) : []
  );
  const [radios, watched] = await Promise.all([
    loadRadios(plan),
    videoIds.length
      ? ListenModel.distinct("track.id", { userId, "track.id": { $in: videoIds } })
      : Promise.resolve([] as string[]),
  ]);
  const seen = new Set<string>(watched);
  const sections = plan.flatMap((section): HomeSection[] => {
    if (section.type == "discover") {
      const items = discover.get(section.genre) || [];
      const params = genrePages.find((genre) => genre.title == section.genre)?.params;
      return items.length && params
        ? [{ type: "discover", title: `Discover ${section.genre}`, params, items }]
        : [];
    }
    if (section.type == "radio") {
      const radio = radios.get(section.playlistId);
      return radio ? [{ type: "radio", radio }] : [];
    }
    if (section.type == "artistVideos") {
      const tracks = (section.tracks || [])
        .filter((track) => !seen.has(track.id))
        .slice(0, ARTIST_VIDEOS_SHOWN);
      return tracks.length
        ? [
            {
              type: "artistVideos",
              artist: { id: section.artistId, name: section.name },
              playlistId: section.playlistId,
              tracks,
            },
          ]
        : [];
    }
    // trending videos are no longer on the home page (layouts built earlier list them)
    if (section.type == "trendingVideos") return [];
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
    dailyMoods: moodCards,
    jumpBackIn,
    sections,
  };
};
