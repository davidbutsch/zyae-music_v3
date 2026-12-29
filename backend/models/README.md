# Audio analysis models

The Docker image copies `discogs-effnet/` from here into `/opt/models/discogs-effnet/`
(see `backend/Dockerfile`). The model files are git-ignored (~21 MB). On a fresh clone,
fetch them once:

```sh
cd backend/models && mkdir -p discogs-effnet && cd discogs-effnet
for f in feature-extractors/discogs-effnet/discogs-effnet-bsdynamic-1.onnx \
         feature-extractors/discogs-effnet/discogs-effnet-bsdynamic-1.json \
         classification-heads/mtg_jamendo_moodtheme/mtg_jamendo_moodtheme-discogs-effnet-1.onnx \
         classification-heads/mtg_jamendo_moodtheme/mtg_jamendo_moodtheme-discogs-effnet-1.json; do
  curl -fLO "https://essentia.upf.edu/models/$f"
done
```

`u2net/u2netp.onnx` (4.6 MB, U^2-Net small: finding the person in an artist's photo for
the daily moods' covers) is git-ignored too:

```sh
cd backend/models && mkdir -p u2net && \
  curl -fL -o u2net/u2netp.onnx https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx
```
