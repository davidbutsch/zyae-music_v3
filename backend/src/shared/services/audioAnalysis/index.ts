import config from "@/config";
import { execFile } from "child_process";
import { Logger } from "@/loaders";
import { TrackAnalysisModel } from "@/models";
import { promisify } from "util";

// Discogs-EffNet runs on a track's audio once it has been sent to the listener (see
// getTrackAudio), never before: playback must not wait on it. One track at a time, at
// the lowest CPU priority, with 2 threads, so that downloads and requests go first.

const run = promisify(execFile);

// run from the working directory, like the ytmusicapi script (see the Dockerfile)
const SCRIPT = "./src/shared/services/audioAnalysis/analyze.py";
// candidates kept, with their scores: which of them count is decided when read (see
// MIN_STYLE_SCORE and MIN_MOOD_SCORE), so the thresholds can change without new analyses
const TOP_STYLES = 10;
const TOP_MOODS = 10;
// raised when what is kept changes: analyses of an older version are done again
// (1: no version, 3 styles and 3 moods; 2: 10 of each)
export const ANALYSIS_VERSION = 2;

/**
 * A style counts once its score reaches this. Style scores are independent sigmoids:
 * among liked tracks the best style is over 0.2 for ~90% of them, the 3rd for ~25%.
 */
export const MIN_STYLE_SCORE = 0.2;
/**
 * A mood counts once its score reaches this. The mood head scores much lower than the
 * styles (the best mood's median is ~0.12), so its threshold is lower: ~70% of tracks
 * get at least one mood, and a track with no strong mood gets none.
 */
export const MIN_MOOD_SCORE = 0.1;

/** The styles and moods of an analysis that reach their thresholds, best first. */
export const strongStyles = <T extends { score: number }>(styles: T[] = []) =>
  styles.filter((s) => s.score >= MIN_STYLE_SCORE);
export const strongMoods = <T extends { score: number }>(moods: T[] = []) =>
  moods.filter((m) => m.score >= MIN_MOOD_SCORE);
const TIMEOUT_MS = 5 * 60 * 1000;
// a failure may be passing (a busy machine, a file replaced mid-read): tried again later
export const RETRY_FAILED_MS = 24 * 60 * 60 * 1000;

type Job = {
  trackId: string;
  path: string;
  /** the file is a short excerpt (see analyzeCandidatePool), not the whole track */
  excerpt: boolean;
  done: Promise<void>;
  resolve: () => void;
};

const queue: Job[] = [];
// by track id: the job waiting or running
const queued = new Map<string, Job>();
// tracks known to have an analysis, so plays of them skip the database
const analyzed = new Set<string>();
let draining = false;

export const isAnalysisPending = (trackId: string) => queued.has(trackId);

/**
 * An analysis in the database needs no audio: one with all its parts is never redone.
 * One of an excerpt is redone from the whole track once it is downloaded (played).
 */
export const COMPLETE_ANALYSIS = {
  state: "done",
  version: ANALYSIS_VERSION,
  excerpt: { $ne: true },
} as const;

/** Enough for the embedding: an excerpt's will do (see analyzeCandidatePool). */
export const USABLE_ANALYSIS = {
  state: "done",
  version: ANALYSIS_VERSION,
} as const;

/**
 * Analyzes the track's audio in the background, unless it has been already. The
 * promise settles once it has been (it never rejects: failures are recorded).
 */
export const queueTrackAnalysis = (
  trackId: string,
  path: string,
  { excerpt = false }: { excerpt?: boolean } = {}
) => {
  if (analyzed.has(trackId)) return Promise.resolve();
  const waiting = queued.get(trackId);
  if (waiting) return waiting.done;

  let resolve!: () => void;
  const done = new Promise<void>((r) => (resolve = r));
  const job = { trackId, path, excerpt, done, resolve };
  queued.set(trackId, job);
  queue.push(job);
  drain();
  return done;
};

const drain = async () => {
  if (draining) return;
  draining = true;
  try {
    while (queue.length) {
      const job = queue.shift()!;
      try {
        await analyze(job.trackId, job.path, job.excerpt);
      } catch (err) {
        Logger.error(`Audio analysis of ${job.trackId}: ${err}`);
      } finally {
        queued.delete(job.trackId);
        job.resolve();
      }
    }
  } finally {
    draining = false;
  }
};

const analyze = async (trackId: string, path: string, excerpt: boolean) => {
  const existing = await TrackAnalysisModel.findOne(
    { trackId },
    { state: 1, analyzedAt: 1, version: 1, excerpt: 1 }
  ).lean();
  // analyses of an older version are done again, however recent: only failures wait
  // to be tried again. An excerpt's is done again from the whole track.
  if (existing?.state === "done" && existing.version === ANALYSIS_VERSION) {
    if (!existing.excerpt) analyzed.add(trackId);
    if (!existing.excerpt || excerpt) return;
  }
  if (
    existing?.state === "failed" &&
    Date.now() - existing.analyzedAt.getTime() < RETRY_FAILED_MS
  )
    return;

  const started = Date.now();
  let update;
  try {
    const { stdout } = await run(
      "nice",
      ["-n", "19", "python3", SCRIPT, path, config.audioModelsPath, String(TOP_STYLES), String(TOP_MOODS)],
      { maxBuffer: 16 * 1024 * 1024, timeout: TIMEOUT_MS }
    );
    const result = JSON.parse(stdout);
    update = {
      state: "done",
      version: ANALYSIS_VERSION,
      model: result.model,
      embedding: result.embedding,
      patches: result.patches,
      genre: result.genre ?? null,
      topStyles: result.topStyles,
      topMoods: result.topMoods,
      seconds: result.seconds,
      ...(excerpt ? { excerpt: true } : {}),
      $unset: { error: 1, ...(excerpt ? {} : { excerpt: 1 }) },
    };
    Logger.info(
      `Analyzed ${trackId} in ${((Date.now() - started) / 1000).toFixed(1)}s: ` +
        result.topStyles
          .slice(0, 3)
          .map((s: any) => `${s.label} ${s.score}`)
          .join(", ")
    );
  } catch (err: any) {
    Logger.warn(`Audio analysis of ${trackId} failed: ${err?.stderr || err}`);
    update = { state: "failed", error: String(err?.stderr || err).slice(0, 2000) };
  }

  await TrackAnalysisModel.updateOne(
    { trackId },
    { ...update, analyzedAt: new Date() },
    { upsert: true }
  );
  // an excerpt's analysis is redone when the whole track comes
  if (!excerpt) analyzed.add(trackId);
};
