import { GenreModel, PoolTrackModel, TrackAnalysisModel } from "@/models";
import { mkdtemp, readFile, rm } from "fs/promises";

import { Logger } from "@/loaders";
import { NOT_GENRES } from "../genres";
import { Track } from "@/types";
import { USABLE_ANALYSIS } from "../audioAnalysis";
import { createWriteStream } from "fs";
import { execFile } from "child_process";
import { join } from "path";
import { promisify } from "util";
import { sameTrack } from "./scoring";
import { tmpdir } from "os";

// Candidate-pool tracks that sound like a given track, wherever YouTube would have put
// them: radios made only from YouTube's radio come out as mainstream as it is (see
// docs/recommendations-experiments.md, "Sound-alikes in radios").
//
// Sound alone is not enough: the pool is mostly hip hop, so everything else looks alike
// to it, and a Latin pop track sounds like an English one. So a sound-alike must also be
// of the seed's scene: its genres (as the genre pages list its artist, and the artists it
// was found beside) must match those of the artists in the seed's own radio.

const run = promisify(execFile);
const SCRIPT = "./src/shared/services/recommendations/soundIndex.py";
const EMBEDDING = 1280;
const DIMS = 64;

export const SOUND_ALIKES = {
  /** cosine to the seed below which a track is no sound-alike */
  minSimilarity: 0.5,
  /** cosine between its genres and those of the seed's radio below which it is off-scene */
  minScene: 0.8,
  /** artists of the seed's radio that must be on genre pages to tell its scene */
  minListed: 5,
  /** the nearest looked at */
  nearest: 300,
};

const REFRESH_MS = 12 * 60 * 60 * 1000;
/** after a failed build, the wait before another try */
const RETRY_MS = 30 * 60 * 1000;

type Genres = Map<string, Float32Array>;
type SoundIndex = {
  ids: string[];
  /** rows x DIMS, unit length */
  sound: Float32Array;
  /** rows x genres, unit length (all 0: unknown) */
  scene: Float32Array;
  mean: Float32Array;
  components: Float32Array;
  /** artist → their share of each genre */
  artistGenres: Genres;
  genres: number;
};

const unit = (vector: Float32Array) => {
  const length = Math.hypot(...vector);
  if (length) for (let i = 0; i < vector.length; i++) vector[i] /= length;
  return vector;
};
const addTo = (sum: Float32Array, vector: Float32Array) => {
  for (let i = 0; i < sum.length; i++) sum[i] += vector[i];
};
const dot = (rows: Float32Array, row: number, vector: Float32Array) => {
  const start = row * vector.length;
  let sum = 0;
  for (let i = 0; i < vector.length; i++) sum += rows[start + i] * vector[i];
  return sum;
};
const readFloats = async (path: string) => {
  const file = await readFile(path);
  return new Float32Array(
    file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
  );
};

const loadArtistGenres = async () => {
  const pages = await GenreModel.find({ title: { $nin: NOT_GENRES }, "artists.0": { $exists: true } })
    .select({ artists: 1 })
    .lean();
  const artistGenres: Genres = new Map();
  pages.forEach((page, g) => {
    for (const { id, count } of page.artists || []) {
      if (!artistGenres.has(id)) artistGenres.set(id, new Float32Array(pages.length));
      artistGenres.get(id)![g] = count;
    }
  });
  for (const shares of artistGenres.values()) {
    const total = shares.reduce((sum, count) => sum + count, 0);
    for (let g = 0; g < shares.length; g++) shares[g] /= total;
  }
  return { artistGenres, genres: pages.length };
};

const build = async (): Promise<SoundIndex | null> => {
  const started = Date.now();
  const { artistGenres, genres } = await loadArtistGenres();

  // each pool track's artist and where it was found, and the genres of each such list
  const pool = new Map<string, { artist: string | null; sources: string[]; release: boolean }>();
  const lists = new Map<string, { sum: Float32Array; listed: number }>();
  const docs = PoolTrackModel.find(
    {},
    { id: 1, sources: 1, "track.artists": 1, "track.album": 1 }
  )
    .lean()
    .cursor();
  for await (const doc of docs) {
    const artist = doc.track.artists[0]?.id || null;
    const sources = doc.sources.map((source) => `${source.kind}:${source.id}`);
    // tracks on no album are mostly fan uploads (sped-up edits, re-uploads)
    pool.set(doc.id, { artist, sources, release: !!doc.track.album?.id });
    const shares = artist && artistGenres.get(artist);
    if (!shares) continue;
    for (const source of sources) {
      const list = lists.get(source) || { sum: new Float32Array(genres), listed: 0 };
      addTo(list.sum, shares);
      list.listed++;
      lists.set(source, list);
    }
  }

  const dir = await mkdtemp(join(tmpdir(), "sound-index-"));
  try {
    const ids: string[] = [];
    const out = createWriteStream(join(dir, "embeddings.f32"));
    const written = new Promise<void>((resolve, reject) => {
      out.on("finish", resolve);
      out.on("error", reject);
    });
    // awaited below; a write error must not go unhandled before that
    written.catch(() => {});
    const analyses = TrackAnalysisModel.find(USABLE_ANALYSIS, { trackId: 1, embedding: 1 })
      .lean()
      .cursor();
    for await (const doc of analyses) {
      if (!pool.get(doc.trackId)?.release || doc.embedding?.length != EMBEDDING) continue;
      ids.push(doc.trackId);
      const row = Buffer.from(Float32Array.from(doc.embedding).buffer);
      if (!out.write(row)) await Promise.race([new Promise((r) => out.once("drain", r)), written]);
    }
    out.end();
    await written;
    // fewer rows than dimensions cannot be told apart
    if (ids.length < 2 * DIMS) return null;

    await run("nice", ["-n", "19", "python3", SCRIPT, dir], { timeout: 10 * 60 * 1000 });
    const [sound, mean, components] = await Promise.all(
      ["projected", "mean", "components"].map((name) => readFloats(join(dir, `${name}.f32`)))
    );

    const scene = new Float32Array(ids.length * genres);
    ids.forEach((id, row) => {
      const { artist, sources } = pool.get(id)!;
      const beside = new Float32Array(genres);
      for (const source of sources) {
        const list = lists.get(source);
        if (!list || list.listed < SOUND_ALIKES.minListed) continue;
        addTo(beside, list.sum.map((sum) => sum / list.listed));
      }
      const own = artist && artistGenres.get(artist);
      const both = unit(beside);
      if (own) addTo(both, unit(own.slice()));
      scene.set(unit(both), row * genres);
    });

    Logger.info(
      `Sound index: ${ids.length} tracks in ${Math.round((Date.now() - started) / 1000)}s`
    );
    return { ids, sound, scene, mean, components, artistGenres, genres };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

let current: SoundIndex | null = null;
let nextBuild = 0;
let building: Promise<void> | null = null;

/** Builds the index in the background if there is none or it is old. Never throws. */
export const refreshSoundIndex = () => {
  if (building || Date.now() < nextBuild) return building || Promise.resolve();
  building = build()
    .then((index) => {
      if (index) current = index;
      nextBuild = Date.now() + (index ? REFRESH_MS : RETRY_MS);
    })
    .catch((err) => {
      Logger.error(`Sound index failed: ${err?.stderr || err}`);
      nextBuild = Date.now() + RETRY_MS;
    })
    .finally(() => {
      building = null;
    });
  return building;
};

/** The genres of the artists in a radio, or null when too few are on genre pages. */
const sceneOf = (index: SoundIndex, radio: Track[]) => {
  const sum = new Float32Array(index.genres);
  let listed = 0;
  for (const track of radio) {
    const shares = track.artists[0]?.id && index.artistGenres.get(track.artists[0].id);
    if (!shares) continue;
    addTo(sum, shares);
    listed++;
  }
  return listed >= SOUND_ALIKES.minListed ? unit(sum) : null;
};

/**
 * Pool tracks that sound like the seed and are of its scene (told by `radio`, YouTube's
 * radio for it), nearest first. None when the seed is not analyzed, its scene cannot be
 * told, or the index is still being made: never waits for it, and never throws.
 */
export const soundAlikes = async (
  seedId: string,
  radio: Track[]
): Promise<{ track: Track; similarity: number }[]> => {
  refreshSoundIndex();
  const index = current;
  if (!index) return [];
  try {
    const scene = sceneOf(index, radio);
    if (!scene) return [];
    const analysis = await TrackAnalysisModel.findOne(
      { trackId: seedId, ...USABLE_ANALYSIS },
      { embedding: 1 }
    ).lean();
    if (analysis?.embedding?.length != EMBEDDING) return [];

    const centred = Float32Array.from(analysis.embedding, (value, i) => value - index.mean[i]);
    const sound = new Float32Array(DIMS);
    for (let d = 0; d < DIMS; d++) sound[d] = dot(index.components, d, centred);
    unit(sound);

    const near: { id: string; similarity: number }[] = [];
    index.ids.forEach((id, row) => {
      if (id == seedId) return;
      const similarity = dot(index.sound, row, sound);
      if (similarity < SOUND_ALIKES.minSimilarity) return;
      if (dot(index.scene, row, scene) < SOUND_ALIKES.minScene) return;
      near.push({ id, similarity });
    });
    near.sort((a, b) => b.similarity - a.similarity);
    near.length = Math.min(near.length, SOUND_ALIKES.nearest);

    const docs = await PoolTrackModel.find(
      { id: { $in: near.map((entry) => entry.id) } },
      { id: 1, track: 1 }
    ).lean();
    const tracks = new Map(docs.map((doc) => [doc.id, doc.track]));
    // one of each track, and none the radio has already
    const seen = new Set(radio.map(sameTrack));
    return near.flatMap(({ id, similarity }) => {
      const track = tracks.get(id);
      if (!track || seen.has(sameTrack(track))) return [];
      seen.add(sameTrack(track));
      return [{ track, similarity }];
    });
  } catch (err) {
    Logger.error(`Sound-alikes of ${seedId} failed: ${err}`);
    return [];
  }
};
