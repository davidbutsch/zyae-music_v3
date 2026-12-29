import { useAppDispatch, useAppSelector } from "@/hooks";
import {
  clearCued,
  saveTime,
  savedQueue,
  savedTime,
  setLoadingAudio,
  setPlayback,
  skipBackward,
  skipForward,
  store,
} from "@/stores";
import { useEffect, useRef } from "react";

import { env } from "@/config";
import { ArtistText } from "@/features/artists";
import { Track } from "@/features/tracks";
import {
  isDownloaded,
  isOffline,
  offlineAudioUrl,
  offlineReady,
} from "@/features/offline";

const mediaSrc = (trackId: string) => `${env.API_URL}/tracks/${trackId}/media`;

// same test the player uses to decide between artwork and video
export const isVideoTrack = (track: Track) =>
  parseInt(track.thumbnails[0].height) / parseInt(track.thumbnails[0].width) !==
  1;

// Safari (16.4+): this page plays music, so it keeps playing when the phone locks
// and ignores the silent switch, like a music app
const audioSession = (
  navigator as Navigator & { audioSession?: { type: string } }
).audioSession;
if (audioSession) audioSession.type = "playback";

// --- the next track, downloaded ahead ---

// Starting the next track when one ends must not wait for the network: a locked
// iPhone suspends a page that has stopped playing, so a request made then may
// never be answered and the queue stops. The next track is downloaded while the
// current one plays and started from memory.
const PREFETCH_MAX_SECONDS = 15 * 60;
let prefetched: { trackId: string; url: string } | null = null;
// the in-memory copy the audio element is playing, freed once it moves on
let playingBlobUrl: string | null = null;

// Downloaded tracks play from the device: from a URL to their stored audio, made when
// needed (and freed like the prefetched ones). Which tracks are downloaded is known once
// the downloads have loaded; until then every track is looked up first.
let downloadsKnown = false;
offlineReady.then(() => (downloadsKnown = true));
/** whether the track's source has to be looked up on the device first */
const needsLookup = (trackId: string) =>
  prefetched?.trackId !== trackId && (!downloadsKnown || isDownloaded(trackId));

const keepPrefetched = (trackId: string, url: string) => {
  if (prefetched) URL.revokeObjectURL(prefetched.url);
  prefetched = { trackId, url };
};

const seconds = (duration?: string) =>
  (duration || "0").split(":").reduce((total, part) => total * 60 + +part, 0);

// Where the restored track should start, until it really plays from there. Kept on
// the element (data-start-at) so the slider can show it before the track has loaded,
// and drop it when the user seeks elsewhere first.
// It belongs to one track (data-start-for): moving to another one drops it.
export const pendingStart = (audio: HTMLAudioElement) =>
  audio.dataset.startAt && audio.dataset.startFor === audio.dataset.trackId
    ? Number(audio.dataset.startAt)
    : null;
const setPendingStart = (audio: HTMLAudioElement, time: number | null) => {
  if (time && time > 0 && audio.dataset.trackId) {
    audio.dataset.startAt = String(time);
    audio.dataset.startFor = audio.dataset.trackId;
  } else {
    delete audio.dataset.startAt;
    delete audio.dataset.startFor;
  }
};

/** Points the audio element at a track; which one is kept in data-track-id. */
const setSource = (
  audio: HTMLAudioElement,
  track: Track,
  options: { url?: string | null } = {}
) => {
  // a downloaded track's stored audio, or the next track downloaded ahead
  let fromMemory = options.url || null;
  if (!fromMemory && prefetched?.trackId === track.id) {
    fromMemory = prefetched.url;
    prefetched = null;
  }

  // No `#t=` start fragment: iOS Safari then reports that position as currentTime
  // but plays from the beginning. The jump is made from code (see pendingStart).
  audio.src = fromMemory || mediaSrc(track.id);
  audio.dataset.trackId = track.id;

  if (playingBlobUrl && playingBlobUrl !== fromMemory)
    URL.revokeObjectURL(playingBlobUrl);
  playingBlobUrl = fromMemory;
};

// --- what was listened to, for recommendations ---

// How long each track really played (seeking past parts does not count) and whether
// it reached the end. Sent to the server when the player moves on to another track,
// and when the page is closed.
let listening: {
  track: Track;
  seconds: number;
  lastTime: number;
  ended: boolean;
  // the audio's own length, taken while it plays: many tracks carry no duration
  duration: number;
} | null = null;

const sendListen = (audio: HTMLAudioElement) => {
  const listen = listening;
  listening = null;
  if (!listen || listen.seconds < 1 || !store.getState().user) return;

  const { palette, ...track } = listen.track;
  const { queueSource } = store.getState().player;

  // keepalive: still sent when the page is closing
  fetch(`${env.API_URL}/users/me/listens`, {
    method: "POST",
    credentials: "include",
    keepalive: true,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      track,
      listenedSeconds: Math.round(listen.seconds),
      durationSeconds: Math.round(listen.duration || seconds(track.duration)),
      ended: listen.ended,
      source: queueSource.id
        ? { id: queueSource.id, type: queueSource.type || "" }
        : undefined,
    }),
  }).catch(() => {});
};

const trackListening = (audio: HTMLAudioElement) => {
  const trackId = audio.dataset.trackId;
  if (!trackId) return;

  if (listening?.track.id !== trackId) {
    sendListen(audio);
    const track = store
      .getState()
      .player.queue.find((queued) => queued.id === trackId);
    if (!track) return;
    listening = {
      track,
      seconds: 0,
      lastTime: audio.currentTime,
      ended: false,
      duration: 0,
    };
    return;
  }

  if (Number.isFinite(audio.duration) && audio.duration > 0)
    listening.duration = audio.duration;

  // played on from where it was (a jump is a seek, not listening)
  const played = audio.currentTime - listening.lastTime;
  if (played > 0 && played < 2) listening.seconds += played;
  listening.lastTime = audio.currentTime;
};

// Starts the next track from inside the audio element's own event handler. iOS only
// lets a locked phone (or a backgrounded PWA) keep playing if the next source is
// set and play() is called right away; going through a React render (and the old
// setTimeout) happens too late, so the queue used to stop at the end of the track.
const playNext = (audio: HTMLAudioElement) => {
  const { queue, activeQueueIndex } = store.getState().player;
  const next = queue[activeQueueIndex + 1];
  if (!next) return;

  store.dispatch(setLoadingAudio(true));
  // downloaded, but not ready ahead of time: read from the device first
  if (needsLookup(next.id)) {
    audio.dataset.trackId = next.id;
    store.dispatch(skipForward());
    offlineAudioUrl(next.id).then((url) => {
      if (audio.dataset.trackId !== next.id) {
        if (url) URL.revokeObjectURL(url);
        return;
      }
      setSource(audio, next, { url });
      audio.play().catch(() => {});
    });
    return;
  }

  setSource(audio, next);
  audio.play().catch(() => {});
  store.dispatch(skipForward());
};

export const Audio = () => {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const dispatch = useAppDispatch();
  const { isPlaying, queue, activeQueueIndex } = useAppSelector(
    (state) => state.player
  );
  const playing = queue[activeQueueIndex];
  const next = queue[activeQueueIndex + 1];

  // the track left playing last time comes back paused, where it was left
  const restoring = useRef(!!savedQueue);

  // remember where in the track it is: every few seconds, and when the app is left
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    let lastSave = 0;
    const save = () => {
      const { queue, activeQueueIndex } = store.getState().player;
      const track = queue[activeQueueIndex];
      // not there yet: saving now would save 0 over where it was left
      if (pendingStart(audio) !== null) return;
      if (track && audio.dataset.trackId === track.id)
        saveTime(track.id, audio.currentTime);
    };
    const onTimeUpdate = () => {
      if (Date.now() - lastSave < 5000) return;
      lastSave = Date.now();
      save();
    };
    const onHidden = () => {
      if (document.visibilityState === "hidden") save();
    };

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("pause", save);
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("pagehide", save);
    return () => {
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("pause", save);
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("pagehide", save);
    };
  }, []);

  // The next track starts just before this one ends, while it is still playing. When
  // a track is left to end, iOS sees nothing playing and suspends a locked (or
  // backgrounded) page right after the `ended` event: the next track is started but
  // never loads, and stays silent. A skip while the sound still plays works, so the
  // player skips itself. timeupdate only comes every ~250 ms, so once the end is
  // near a timer is set for the exact moment (the page still runs: it is playing).
  // The margin can be tried out on the phone without a rebuild:
  //   localStorage.earlySkipSeconds = "0.2"   (then reload)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const override = Number(localStorage.getItem("earlySkipSeconds"));
    const EARLY_SECONDS = override > 0 ? override : 0.1;
    // how far ahead of that the timer is set (a few timeupdates' worth)
    const ARM_SECONDS = 1.5;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let armedFor: string | undefined;

    const remaining = () => audio.duration - audio.currentTime;
    const canSkip = () => {
      if (audio.paused || !Number.isFinite(audio.duration)) return false;
      // only from the track the queue is on (not one still loading), and only once:
      // playNext points the element at the next track
      const { queue, activeQueueIndex } = store.getState().player;
      if (audio.dataset.trackId !== queue[activeQueueIndex]?.id) return false;
      return !!queue[activeQueueIndex + 1];
    };
    const skip = () => {
      clearTimeout(timer);
      timer = undefined;
      armedFor = undefined;
      if (!canSkip() || remaining() > EARLY_SECONDS + 0.05) return;

      // played to the end, as far as listens go (its `ended` will not come)
      trackListening(audio);
      if (listening?.track.id === audio.dataset.trackId) listening!.ended = true;
      sendListen(audio);

      playNext(audio);
    };

    const onTimeUpdate = () => {
      if (!canSkip()) return;
      const left = remaining();
      // already inside the margin (a late timeupdate, or a seek near the end)
      if (left <= EARLY_SECONDS) return skip();
      if (left > ARM_SECONDS || armedFor === audio.dataset.trackId) return;
      armedFor = audio.dataset.trackId;
      timer = setTimeout(
        skip,
        ((left - EARLY_SECONDS) * 1000) / (audio.playbackRate || 1)
      );
    };
    // paused or seeked: the timer no longer matches, timeupdate sets it again
    const disarm = () => {
      clearTimeout(timer);
      timer = undefined;
      armedFor = undefined;
    };

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("pause", disarm);
    audio.addEventListener("seeking", disarm);
    return () => {
      disarm();
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("pause", disarm);
      audio.removeEventListener("seeking", disarm);
    };
  }, []);

  // Back from a locked phone or the home screen: if the next track was started while
  // iOS had the page suspended, it may be stuck "playing" without a sound (the lock
  // screen even keeps counting). Load it again and carry on.
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (!store.getState().player.isPlaying || !audio.src) return;
      const stuck = audio.paused || audio.readyState < 3;
      if (!stuck) return;
      const time = audio.currentTime;
      audio.load();
      audio.addEventListener(
        "loadedmetadata",
        () => {
          if (time > 0) audio.currentTime = time;
        },
        { once: true }
      );
      audio.play().catch(() => {});
    };

    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  // what is listened to (see trackListening)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => {
      if (!audio.paused) trackListening(audio);
    };
    const onSeeked = () => {
      if (listening?.track.id === audio.dataset.trackId)
        listening!.lastTime = audio.currentTime;
    };
    const onEnded = () => {
      trackListening(audio);
      if (listening?.track.id === audio.dataset.trackId) listening!.ended = true;
      sendListen(audio);
    };
    const onPageHide = () => sendListen(audio);

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("seeked", onSeeked);
    audio.addEventListener("ended", onEnded);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("seeked", onSeeked);
      audio.removeEventListener("ended", onEnded);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, []);

  useEffect(() => {
    if (isPlaying) audioRef.current?.play().catch(() => {});
    else audioRef.current?.pause();
  }, [isPlaying]);

  // download the next track while this one plays (see prefetched)
  useEffect(() => {
    if (!next || prefetched?.trackId === next.id) return;
    let cancelled = false;
    const controller = new AbortController();

    offlineReady.then(async () => {
      if (cancelled) return;
      // downloaded: ready from the device, whatever its length
      if (isDownloaded(next.id)) {
        const url = await offlineAudioUrl(next.id);
        if (url && cancelled) URL.revokeObjectURL(url);
        else if (url) keepPrefetched(next.id, url);
        return;
      }
      if (isOffline()) return;

      // a music video's video is downloaded separately, and takes the longest
      if (isVideoTrack(next))
        fetch(`${env.API_URL}/tracks/${next.id}/video`, {
          method: "HEAD",
        }).catch(() => {});
      // (its audio is no bigger than a track's, so it is kept in memory all the same:
      // fetched from the network, it would not start on a locked phone)
      if (seconds(next.duration) > PREFETCH_MAX_SECONDS) {
        // too big to keep in memory: at least have the server fetch it now
        // (HEAD only waits for the server's download; nothing is sent here)
        fetch(mediaSrc(next.id), { method: "HEAD" }).catch(() => {});
        return;
      }

      fetch(mediaSrc(next.id), { signal: controller.signal })
        .then((res) => (res.ok ? res.blob() : Promise.reject()))
        .then((blob) => keepPrefetched(next.id, URL.createObjectURL(blob)))
        .catch(() => {});
    });
    // the queue changed before it arrived: it is not the next track any more
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [next?.id]);

  useEffect(() => {
    const audio = audioRef.current;
    let retries = 0;
    let retryTimeout: ReturnType<typeof setTimeout> | undefined;
    // a track restored from last time, or cued (a shared track), waits for the play
    // button, retried or not
    const cued = store.getState().player.cued;
    const autoplay = !restoring.current && !cued;

    const handleLoadedData = () => {
      dispatch(setLoadingAudio(false));
    };

    // the first request for a track can fail while the server is still fetching it,
    // so reload the same source a couple of times before giving up
    const handleError = () => {
      if (retries++ < 2) {
        retryTimeout = setTimeout(() => {
          audio?.load();
          if (autoplay) audio?.play().catch(() => {});
        }, 1000 * retries);
      } else dispatch(setLoadingAudio(false));
    };

    // Points the element at the playing track: a downloaded one is read from the
    // device first (the effect may have moved on by then)
    let cancelled = false;
    const load = (
      audio: HTMLAudioElement,
      play: boolean
    ) => {
      const go = (url?: string | null) => {
        setSource(audio, playing, { url });
        if (play) audio.play().catch(() => {});
      };
      if (!needsLookup(playing.id)) return go();
      audio.dataset.trackId = playing.id;
      offlineAudioUrl(playing.id).then((url) => {
        if (!cancelled) go(url);
        else if (url) URL.revokeObjectURL(url);
      });
    };

    if (audioRef.current && playing) {
      if (restoring.current) {
        // load it without playing (and without the loading spinner: nothing waits)
        const time = savedTime(playing.id);
        audioRef.current.dataset.trackId = playing.id;
        setPendingStart(audioRef.current, time);
        load(audioRef.current, false);
      } else if (cued) {
        // from the start, even if it is the track that was playing
        audioRef.current.dataset.trackId = playing.id;
        setPendingStart(audioRef.current, null);
        audioRef.current.pause();
        load(audioRef.current, false);
      }
      // loading
      else if (audioRef.current.dataset.trackId !== playing.id) {
        dispatch(setLoadingAudio(true));
        load(audioRef.current, true);
      } else if (audioRef.current.readyState >= 2)
        // already started by playNext and loaded before this effect ran
        dispatch(setLoadingAudio(false));

      // the video of a music video takes the server longer to download than its
      // audio, so it starts now (HEAD only waits for the server's download)
      if (isVideoTrack(playing) && !isOffline())
        fetch(`${env.API_URL}/tracks/${playing.id}/video`, {
          method: "HEAD",
        }).catch(() => {});

      restoring.current = false;
      if (cued) dispatch(clearCued());

      audioRef.current.addEventListener("loadeddata", handleLoadedData);
      audioRef.current.addEventListener("error", handleError);

      // metadata
      navigator.mediaSession.metadata = new MediaMetadata({
        title: playing.title,
        artist: ArtistText({ artists: playing.artists }),
        album: playing.album?.title,
        artwork: [
          {
            src: playing.thumbnails[playing.thumbnails.length - 1].url,
            sizes: "512x512",
          },
          {
            src: playing.thumbnails[0].url,
            sizes: "128x128",
          },
          {
            src: playing.thumbnails[0].url,
            sizes: "96x96",
          },
        ],
      });

      navigator.mediaSession.setActionHandler("play", () =>
        audioRef.current?.play()
      );
      navigator.mediaSession.setActionHandler("pause", () =>
        audioRef.current?.pause()
      );
      navigator.mediaSession.setActionHandler("previoustrack", () => {
        if (audioRef.current && audioRef.current.currentTime > 5)
          audioRef.current.currentTime = 0;
        else dispatch(skipBackward());
      });
      navigator.mediaSession.setActionHandler("nexttrack", () => {
        if (audioRef.current) playNext(audioRef.current);
      });
      navigator.mediaSession.setActionHandler("seekto", (time) => {
        if (audioRef.current?.currentTime)
          audioRef.current.currentTime = time.seekTime || 0;
      });
    }

    // audio event listeners
    const handlePlay = () => dispatch(setPlayback(true));
    const handlePause = () => {
      // a track that just ended also fires pause; marking playback as stopped then
      // would pause the next track as soon as React catches up
      const { queue, activeQueueIndex } = store.getState().player;
      if (audioRef.current?.ended && queue[activeQueueIndex + 1]) return;
      dispatch(setPlayback(false));
    };
    const handleEnded = () => {
      if (audioRef.current) playNext(audioRef.current);
    };

    // The restored track's start. Safari ignores a jump made before the track has
    // loaded (and on iOS it only loads once played), so it is made again at each
    // step until the track really plays from there. Then saving may resume.
    const startRestored = () => {
      if (!audio) return;
      const time = pendingStart(audio);
      // Not before the audio itself is there (HAVE_CURRENT_DATA): a jump made with
      // only the metadata (a downloaded track, played from memory, before it is
      // played) never finishes on iOS. It plays from the start while currentTime
      // stays at the target and timeupdate stops, and the jump is not made again
      // as it is still "seeking".
      if (time === null || audio.readyState < 2) return;
      // left at the very end: it starts over instead
      if (Number.isFinite(audio.duration) && time >= audio.duration - 1)
        return setPendingStart(audio, null);
      if (Math.abs(audio.currentTime - time) > 1.5) {
        if (!audio.seeking) audio.currentTime = time;
      } else if (!audio.paused && !audio.seeking) setPendingStart(audio, null);
    };
    const restoreEvents = [
      "loadedmetadata",
      "canplay",
      "playing",
      "seeked",
      "timeupdate",
    ];

    if (audioRef) {
      audioRef.current?.addEventListener("play", handlePlay);
      audioRef.current?.addEventListener("pause", handlePause);
      audioRef.current?.addEventListener("ended", handleEnded);
    }
    restoreEvents.forEach((type) =>
      audio?.addEventListener(type, startRestored)
    );

    return () => {
      cancelled = true;
      restoreEvents.forEach((type) =>
        audio?.removeEventListener(type, startRestored)
      );
      // (a different track drops the restored position: see pendingStart)
      clearTimeout(retryTimeout);
      audio?.removeEventListener("loadeddata", handleLoadedData);
      audio?.removeEventListener("error", handleError);

      audioRef.current?.removeEventListener("play", handlePlay);
      audioRef.current?.removeEventListener("pause", handlePause);
      audioRef.current?.removeEventListener("ended", handleEnded);
    };
  }, [playing]);

  return <audio ref={audioRef} id="audio" />;
};
