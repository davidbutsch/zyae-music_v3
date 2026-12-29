import { DailyMood, TasteProfile, Track, TrackAnalysis } from "@/types";
import {
  PlaylistModel,
  PoolTrackModel,
  TasteProfileModel,
  TrackAnalysisModel,
  UserModel,
} from "@/models";
import { mkdtemp, rm, writeFile } from "fs/promises";
import { createWriteStream } from "fs";
import { execFile } from "child_process";
import { join } from "path";
import { tmpdir } from "os";
import { promisify } from "util";

import { Logger } from "@/loaders";
import { Types } from "mongoose";
import { USABLE_ANALYSIS } from "../audioAnalysis";
import { artistKey, sameTrack } from "./scoring";
import { createPlaylist } from "../playlists";
import { removeCovers, updateMoodCover } from "../covers";
import { savedPlaylistIds } from "./refreshMixes";

const run = promisify(execFile);
const SCRIPT = "./src/shared/services/recommendations/soundClusters.py";
const DAY = 24 * 60 * 60 * 1000;

/**
 * Daily Moods: the user's liked tracks grouped by how they sound (k-means on their
 * audio embeddings), and for each group a playlist of candidate-pool tracks that sound
 * like it, new each day. See soundClusters.py for how the groups and tracks are chosen,
 * and docs/recommendations-experiments.md (section 8) for how they were tried out.
 *
 * Every knob is here, the same for everyone.
 */
export const DAILY_MOODS = {
  /** groups: at most this many ... */
  maxK: 6,
  /** ... each with at least this many liked tracks ... */
  minSize: 15,
  /** ... and distinct enough (silhouette): the largest k that passes is taken */
  minSilhouette: 0.2,
  /** new tracks per mood */
  picks: 25,
  /** chosen among this many of the pool tracks nearest the group's centre */
  nearest: 300,
  /** 1: the nearest only; lower spreads the picks out over the group's side of the taste */
  mmr: 0.7,
  perArtist: 2,
  /** played down: tracks in the user's radios of the last few days (so the two differ) */
  penalty: 0.15,
  radioDays: 3,
  /** liked tracks below this score (skipped) are left out */
  skippedScore: -0.2,
  /** the group's own liked tracks put in each day, rotated among its most typical */
  references: 4,
  typical: 12,
  /** a mood with fewer new tracks than this is left out */
  minPicks: 10,
  /** a new group takes over yesterday's playlist when they share this much (Jaccard) */
  sameMood: 0.5,
};

/** Moods that read as a mood in a title ("Dark Trap"); the rest are themes or uses. */
const MOOD_WORDS: Record<string, string> = {
  calm: "Calm", cool: "Cool", dark: "Dark", deep: "Deep", dramatic: "Dramatic",
  dream: "Dreamy", emotional: "Emotional", energetic: "Energetic", epic: "Epic",
  fun: "Fun", groovy: "Groovy", happy: "Happy", heavy: "Heavy", hopeful: "Hopeful",
  inspiring: "Inspiring", meditative: "Meditative", melancholic: "Melancholic",
  melodic: "Melodic", motivational: "Motivational", positive: "Positive",
  powerful: "Powerful", relaxing: "Relaxing", retro: "Retro", romantic: "Romantic",
  sad: "Sad", sexy: "Sexy", slow: "Slow", soft: "Soft", upbeat: "Upbeat",
  uplifting: "Uplifting", fast: "Fast",
};
/** shorter names for some styles in a title */
const STYLE_WORDS: Record<string, string> = {
  "Contemporary R&B": "R&B",
  "RnB/Swing": "R&B",
};
/** a style or mood must reach this mean score in a group to name it ... */
const LABEL_FLOOR = 0.03;
/** ... and a mood stand out this much (see nameMood) to go before the style */
const MOOD_STANDOUT = 0.2;

type Labels = Pick<TrackAnalysis, "topStyles" | "topMoods">;

/**
 * The group's name: its most distinctive style, and its mood if one stands out ("Meditative
 * Ambient"). Distinctive against all the user's liked tracks: how far above its usual
 * level a tag is in the group, over the square root of that level (like a Poisson
 * z-score), so a tag all their tracks share ("Trap") doesn't name every group.
 */
const nameMood = (members: Labels[], all: Labels[], taken: Set<string>) => {
  const means = (tracks: Labels[], pick: (t: Labels) => { key: string; score: number }[]) => {
    const sums = new Map<string, number>();
    for (const track of tracks)
      for (const { key, score } of pick(track)) sums.set(key, (sums.get(key) || 0) + score);
    return new Map([...sums].map(([key, sum]) => [key, sum / Math.max(tracks.length, 1)]));
  };
  const distinctive = (pick: (t: Labels) => { key: string; score: number }[]) => {
    const inside = means(members, pick);
    const overall = means(all, pick);
    return [...inside]
      .filter(([, mean]) => mean >= LABEL_FLOOR)
      .map(([key, mean]) => {
        const usual = Math.max(overall.get(key) || 0, 1e-3);
        return { key, standout: (mean - usual) / Math.sqrt(usual) };
      })
      .sort((a, b) => b.standout - a.standout);
  };
  const styles = [
    ...new Set(
      distinctive((t) =>
        (t.topStyles || []).map((s) => {
          const style = s.style || s.label;
          return { key: STYLE_WORDS[style] || style, score: s.score };
        })
      ).map((entry) => entry.key)
    ),
  ];
  const mood = distinctive((t) =>
    (t.topMoods || [])
      .filter((m) => MOOD_WORDS[m.mood])
      .map((m) => ({ key: MOOD_WORDS[m.mood], score: m.score }))
  ).find((entry) => entry.standout >= MOOD_STANDOUT)?.key;

  const name = [mood, styles[0]].filter(Boolean).join(" ") || "Mood";
  const candidates = [name, ...styles.slice(1, 3).map((style) => `${name} & ${style}`)];
  const title =
    candidates.find((title) => !taken.has(title)) || `${name} ${taken.size + 1}`;
  taken.add(title);
  return title;
};

type Rows = ReturnType<typeof createWriteStream>;

/** Each track's embedding, as float32, onto the file the script reads; says which had one. */
const writeEmbeddings = async (out: Rows, ids: string[]) => {
  const rows = new Map<string, Buffer>();
  const cursor = TrackAnalysisModel.find(
    { trackId: { $in: ids }, ...USABLE_ANALYSIS },
    { trackId: 1, embedding: 1 }
  )
    .lean()
    .cursor();
  for await (const doc of cursor)
    if (doc.embedding?.length == 1280)
      rows.set(doc.trackId, Buffer.from(Float32Array.from(doc.embedding).buffer));
  const kept = ids.filter((id) => rows.has(id));
  for (const id of kept)
    if (!out.write(rows.get(id)!)) await new Promise((r) => out.once("drain", r));
  return kept;
};

type UserInput = {
  profile: TasteProfile;
  liked: Track[];
};

const loadUser = async (userId: Types.ObjectId): Promise<UserInput | null> => {
  const [profile, user] = await Promise.all([
    TasteProfileModel.findOne({ userId }).lean(),
    UserModel.findById(userId).select({ tracksId: 1 }).lean(),
  ]);
  if (!profile || !user?.tracksId) return null;
  const likes = await PlaylistModel.findOne({ id: user.tracksId }).select({ tracks: 1 }).lean();
  return { profile, liked: likes?.tracks || [] };
};

/** Makes or remakes the Daily Moods of the given users (all with a profile by default). */
const buildDailyMoods = async (userIds?: Types.ObjectId[]) => {
  const started = Date.now();
  const ids = userIds || (await TasteProfileModel.distinct("userId"));
  const users = (await Promise.all(ids.map(loadUser))).filter((u): u is UserInput => !!u);
  // marked done for today whatever comes of it, so the check before a rebuild stays cheap
  const without = ids.filter((id) => !users.some((u) => String(u.profile.userId) == String(id)));
  if (without.length)
    await TasteProfileModel.updateMany(
      { userId: { $in: without } },
      { $set: { "dailyMoods.builtAt": new Date() } }
    );
  if (!users.length) return;

  // the pool, one of each track (a music video and its song are the same track)
  const poolSeen = new Set<string>();
  const poolAll: Track[] = [];
  // not those found only to fill out a genre: moods go by sound alone, which does not
  // tell a genre nobody asked for from the user's own
  const forUsers = { "sources.kind": { $in: ["playlist", "likedRadio"] } };
  for await (const doc of PoolTrackModel.find(forUsers, { track: 1 }).lean().cursor()) {
    const key = sameTrack(doc.track);
    if (poolSeen.has(key)) continue;
    poolSeen.add(key);
    poolAll.push(doc.track);
  }

  const dir = await mkdtemp(join(tmpdir(), "daily-moods-"));
  try {
    const likedIds = [...new Set(users.flatMap((u) => u.liked.map((t) => t.id)))];
    // the liked tracks' rows first, then the pool's
    const out = createWriteStream(join(dir, "embeddings.f32"));
    const likedKept = await writeEmbeddings(out, likedIds);
    const poolKept = new Set(await writeEmbeddings(out, poolAll.map((t) => t.id)));
    await new Promise<void>((resolve, reject) =>
      out.end((err?: Error | null) => (err ? reject(err) : resolve()))
    );
    const pool = poolAll.filter((t) => poolKept.has(t.id));
    if (pool.length < DAILY_MOODS.picks) return;

    const likedRow = new Map(likedKept.map((id, i) => [id, i]));
    const analyses = new Map(
      (
        await TrackAnalysisModel.find(
          { trackId: { $in: likedKept } },
          { trackId: 1, topStyles: 1, topMoods: 1 }
        ).lean()
      ).map((a) => [a.trackId, a])
    );

    const since = new Date(Date.now() - DAILY_MOODS.radioDays * DAY);
    const inputs = await Promise.all(
      users.map(async ({ profile, liked }) => {
        const skipped = new Set(
          profile.trackScores
            .filter((s) => s.score < DAILY_MOODS.skippedScore)
            .map((s) => s.id)
        );
        const removed = new Set((profile.removed || []).map((r) => r.id));
        const yesterday = new Set(profile.dailyMoods?.moods?.flatMap((m) => m.trackIds) || []);
        const likedKeys = new Set(liked.map(sameTrack));
        const likedSet = new Set(liked.map((t) => t.id));
        const knownArtists = new Set([
          ...profile.artists.filter((a) => a.weight > 0).map((a) => a.id),
          ...liked.flatMap((t) => t.artists.map((a) => a.id).filter(Boolean) as string[]),
        ]);
        const radios = await PlaylistModel.find({
          "radio.userId": String(profile.userId),
          "radio.builtAt": { $gte: since },
        })
          .select({ "tracks.id": 1 })
          .lean();
        const inRadios = new Set(radios.flatMap((r) => r.tracks.map((t) => t.id)));

        const exclude: number[] = [];
        const known: number[] = [];
        const penalize: number[] = [];
        pool.forEach((track, row) => {
          if (
            likedSet.has(track.id) ||
            likedKeys.has(sameTrack(track)) ||
            skipped.has(track.id) ||
            removed.has(track.id) ||
            track.artists.some((a) => a.id && removed.has(a.id)) ||
            yesterday.has(track.id)
          )
            exclude.push(row);
          if (track.artists.some((a) => a.id && knownArtists.has(a.id))) known.push(row);
          if (inRadios.has(track.id)) penalize.push(row);
        });
        return {
          userId: String(profile.userId),
          liked: liked
            .filter((t) => !skipped.has(t.id) && !removed.has(t.id))
            .flatMap((t) => (likedRow.has(t.id) ? [likedRow.get(t.id)!] : [])),
          exclude,
          known,
          penalize,
        };
      })
    );

    await writeFile(
      join(dir, "input.json"),
      JSON.stringify({
        likedRows: likedKept.length,
        pool: { artist: pool.map(artistKey) },
        users: inputs,
        settings: DAILY_MOODS,
      })
    );
    const { stdout } = await run("nice", ["-n", "19", "python3", SCRIPT, dir], {
      maxBuffer: 64 * 1024 * 1024,
      timeout: 15 * 60 * 1000,
    });
    const result: {
      variance: number;
      users: {
        userId: string;
        k?: number;
        silhouette?: number;
        clusters: { members: number[]; picks: { row: number }[] }[];
      }[];
    } = JSON.parse(stdout);

    for (const found of result.users) {
      const user = users.find((u) => String(u.profile.userId) == found.userId)!;
      const likedById = new Map(user.liked.map((t) => [t.id, t]));
      const groups = found.clusters.map((cluster) => ({
        members: cluster.members.map((row) => likedKept[row]),
        picks: cluster.picks.map((pick) => pool[pick.row]),
      }));
      await saveMoods(user.profile, groups, likedById, analyses);
      Logger.info(
        `Daily moods for ${found.userId}: ` +
          (found.k
            ? `k=${found.k} (silhouette ${found.silhouette})`
            : "too few liked tracks that sound apart")
      );
    }
    Logger.info(
      `Daily moods built for ${users.length} users from ${pool.length} pool tracks ` +
        `(PCA keeps ${Math.round(result.variance * 100)}%) in ${Math.round(
          (Date.now() - started) / 1000
        )}s`
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

/**
 * Turns the groups into playlists. A group that shares most of its liked tracks with
 * one of yesterday's takes over that playlist (so a saved mood stays the same one);
 * yesterday's that none took over are deleted, unless saved.
 */
const saveMoods = async (
  profile: TasteProfile,
  groups: { members: string[]; picks: Track[] }[],
  likedById: Map<string, Track>,
  analyses: Map<string, Labels>
) => {
  const old = profile.dailyMoods?.moods || [];
  const saved = await savedPlaylistIds(profile.userId);
  const jaccard = (a: string[], b: string[]) => {
    const set = new Set(a);
    const both = b.filter((id) => set.has(id)).length;
    return both / (a.length + b.length - both || 1);
  };

  // yesterday's moods to groups, the closest pairs first
  const pairs = groups
    .flatMap((group, g) => old.map((mood, o) => ({ g, o, sim: jaccard(group.members, mood.members) })))
    .filter((pair) => pair.sim >= DAILY_MOODS.sameMood)
    .sort((a, b) => b.sim - a.sim);
  const takenOver = new Map<number, DailyMood>();
  const usedOld = new Set<number>();
  for (const { g, o } of pairs)
    if (!takenOver.has(g) && !usedOld.has(o)) {
      takenOver.set(g, old[o]);
      usedOld.add(o);
    }

  const allLabels = [...likedById.keys()].flatMap((id) =>
    analyses.has(id) ? [analyses.get(id)!] : []
  );
  const titles = new Set<string>();
  const day = Math.floor(Date.now() / DAY);
  const moods: DailyMood[] = [];

  for (const [g, group] of groups.entries()) {
    if (group.picks.length < DAILY_MOODS.minPicks) continue;
    const memberLabels = group.members.flatMap((id) => (analyses.has(id) ? [analyses.get(id)!] : []));
    const title = nameMood(memberLabels, allLabels, titles);

    // a few of its own liked tracks, different each day, among the new ones
    const typical = group.members.slice(0, DAILY_MOODS.typical);
    const references = Array.from(
      { length: Math.min(DAILY_MOODS.references, typical.length) },
      (_, i) => likedById.get(typical[(day * DAILY_MOODS.references + i) % typical.length])
    ).filter((t): t is Track => !!t);
    const tracks = [...group.picks];
    references.forEach((track, i) => tracks.splice(Math.min(i * 7, tracks.length), 0, track));

    const counts = new Map<string, number>();
    for (const id of group.members) {
      const name = likedById.get(id)?.artists[0]?.name;
      if (name) counts.set(name, (counts.get(name) || 0) + 1);
    }
    const artists = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name);
    const description = `Your Daily Mood #${moods.length + 1}`;

    const previous = takenOver.get(g);
    const playlist =
      (previous && (await PlaylistModel.findById(previous.playlistId))) ||
      (await createPlaylist({
        title,
        description,
        author: { name: "Zyae Music", id: null },
        tracks,
      }));
    playlist.title = title;
    playlist.description = description;
    playlist.tracks = tracks;
    playlist.trackCount = tracks.length;
    // a photo of one of its artists, with its number among the day's moods
    await updateMoodCover(
      playlist,
      artists,
      moods.length + 1,
      tracks[0]?.thumbnails.at(-1)?.url
    );
    await playlist.save();

    moods.push({
      playlistId: playlist.id,
      title,
      members: group.members,
      trackIds: group.picks.map((t) => t.id),
      artists,
    });
  }

  for (const mood of old)
    if (!moods.some((kept) => kept.playlistId == mood.playlistId) && !saved.has(mood.playlistId)) {
      await removeCovers(mood.playlistId);
      await PlaylistModel.deleteOne({ _id: mood.playlistId });
    }

  await TasteProfileModel.updateOne(
    { userId: profile.userId },
    { $set: { dailyMoods: { builtAt: new Date(), moods } } }
  );
};

let chain: Promise<void> = Promise.resolve();

/** One build at a time (each reads the whole pool): later calls wait their turn. */
const queue = (userIds?: Types.ObjectId[]) => {
  const next = chain.then(() => buildDailyMoods(userIds));
  chain = next.catch((err) => {
    Logger.error(`Daily moods failed: ${err?.stderr || err}`);
  });
  return chain;
};

/** Everyone's Daily Moods, made again (daily). */
export const refreshDailyMoods = () => queue();

/**
 * Made again past this, by a rebuild or at start: a day and a bit, so the daily job (at
 * a fixed hour) stays the one that makes them, but a day it missed is made up for.
 */
const STALE_MS = 26 * 60 * 60 * 1000;

const staleQuery = () => ({
  $or: [
    { "dailyMoods.builtAt": { $exists: false } },
    { "dailyMoods.builtAt": { $lt: new Date(Date.now() - STALE_MS) } },
  ],
});

/** The user's Daily Moods, if they have none yet or the daily job missed them. */
export const refreshDailyMoodsIfStale = async (userId: Types.ObjectId | string) => {
  const profile = await TasteProfileModel.findOne({ userId, ...staleQuery() })
    .select({ userId: 1 })
    .lean();
  if (profile) await queue([profile.userId]);
};

/** Whether anyone's Daily Moods are missing or out of date (at start, after a day down). */
export const dailyMoodsStale = async () => !!(await TasteProfileModel.exists(staleQuery()));
