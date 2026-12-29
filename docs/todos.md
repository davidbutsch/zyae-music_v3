# Todos

Ideas parked for later. See `recommendations-mainstream-bias.md` for the context.

## Recommendations

- **Check out ListenBrainz** as an outside source of less-known music.
  - LB Radio takes prompts (`artist:(…)`, `tag:(…)`) and has easy / medium / hard
    modes; hard mode is meant for deep cuts.
  - Also has similar-artist and similar-recording datasets. Reads need no key.
  - To check: the API details, rate limits, and how well hip hop and cloud rap are
    covered.
  - Each result needs a YouTube Music `search` ("artist title") to map it back to a
    video id, so use it for seeds and candidates, not whole playlists.
- **Approachability model** (dropped from the current plan).
  - Essentia's model zoo may have *approachability* and *engagement* heads built on
    Discogs-EffNet embeddings. Approachability is roughly how mainstream a track
    sounds.
  - It would run on the embeddings we already store, like the mood head, with no extra
    audio decoding, and give a "sounds mainstream" score to penalize or prefer.
  - To check: do the heads exist, and are there ONNX exports for discogs-effnet like
    the mood head's?
