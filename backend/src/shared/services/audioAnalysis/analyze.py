"""
Analyzes one audio file with Discogs-EffNet (https://essentia.upf.edu/models.html).

    python3 analyze.py <audio file> <model dir> [top n styles] [top n moods]

Prints one JSON object on stdout:
    model         the model's name
    patches       T, the number of ~2 s windows the track was cut into
    embedding     the mean over the T windows of the 1280-d embeddings (T x 1280 -> 1280)
    topStyles     the top n of the 400 Discogs styles, as genre + style ("Hip Hop---Trap")
    genre         the generic genre ("Hip Hop"): the parent of the best scoring style
    topMoods      the top n of the 56 MTG-Jamendo moods and themes ("dark", "party"),
                  from the mtg_jamendo_moodtheme head run on each window's embedding
    seconds       how much audio was analyzed

Essentia itself ships no arm64 (Raspberry Pi) wheels, so the ONNX export of the model
runs on onnxruntime, and Essentia's input stage (TensorflowInputMusiCNN, as used by
TensorflowPredictEffnetDiscogs) is reproduced here with numpy:
16 kHz mono, 512-sample Hann frames every 256 samples, 96 Slaney mel bands of the
power spectrum (0-8 kHz, unit_tri), log10(1 + 10000 x), then 128-frame patches every
62 frames.

The model's style scores are independent sigmoids (multi-label), not a softmax: they
do not sum to 1, and a track can score high in several styles.
"""

import json
import os
import subprocess
import sys

import numpy as np
import onnxruntime as ort

MODEL = "discogs-effnet-bsdynamic-1"
MOOD_HEAD = "mtg_jamendo_moodtheme-discogs-effnet-1"
SAMPLE_RATE = 16000
FRAME_SIZE = 512
HOP_SIZE = 256
MEL_BANDS = 96
PATCH_SIZE = 128
PATCH_HOP = 62
BATCH = 16
# a long mix or podcast is judged by its first 10 minutes: enough to tell the style,
# and it bounds the memory and time spent on one file
MAX_SECONDS = 600
# leaves the other cores to the server and to the next download
THREADS = 2


def decode(path, start=0.0, seconds=MAX_SECONDS):
    raw = subprocess.run(
        [
            "ffmpeg", "-nostdin", "-v", "error",
            *(["-ss", str(start)] if start else []), "-i", path,
            "-t", str(min(seconds, MAX_SECONDS)), "-ac", "1", "-ar", str(SAMPLE_RATE),
            "-f", "f32le", "-",
        ],
        check=True,
        capture_output=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.float32)


def hz_to_mel(f):
    # Slaney: linear below 1 kHz, logarithmic above
    f = np.asarray(f, dtype=np.float64)
    min_log_hz, min_log_mel, logstep = 1000.0, 15.0, np.log(6.4) / 27.0
    return np.where(
        f < min_log_hz,
        f * 3.0 / 200.0,
        min_log_mel + np.log(np.maximum(f, 1e-10) / min_log_hz) / logstep,
    )


def mel_to_hz(m):
    m = np.asarray(m, dtype=np.float64)
    min_log_hz, min_log_mel, logstep = 1000.0, 15.0, np.log(6.4) / 27.0
    return np.where(
        m < min_log_mel,
        m * 200.0 / 3.0,
        min_log_hz * np.exp(logstep * (m - min_log_mel)),
    )


def mel_filters():
    bins = FRAME_SIZE // 2 + 1
    bin_hz = np.arange(bins) * SAMPLE_RATE / FRAME_SIZE
    edges = mel_to_hz(np.linspace(hz_to_mel(0), hz_to_mel(SAMPLE_RATE / 2), MEL_BANDS + 2))

    weights = np.zeros((MEL_BANDS, bins))
    for i in range(MEL_BANDS):
        lo, mid, hi = edges[i], edges[i + 1], edges[i + 2]
        rising = (bin_hz - lo) / (mid - lo)
        falling = (hi - bin_hz) / (hi - mid)
        # unit_tri: every triangle has the same area
        weights[i] = np.maximum(0, np.minimum(rising, falling)) * 2.0 / (hi - lo)
    return weights.astype(np.float32)


def melspectrogram(audio):
    # frames are centred on multiples of the hop, the first on sample 0
    padded = np.pad(audio, FRAME_SIZE // 2)
    n_frames = 1 + len(audio) // HOP_SIZE
    frames = np.lib.stride_tricks.as_strided(
        padded,
        shape=(n_frames, FRAME_SIZE),
        strides=(padded.strides[0] * HOP_SIZE, padded.strides[0]),
    )
    window = np.hanning(FRAME_SIZE).astype(np.float32)
    power = np.abs(np.fft.rfft(frames * window, axis=1)) ** 2
    mel = power.astype(np.float32) @ mel_filters().T
    return np.log10(1 + 10000 * mel).astype(np.float32)


def patches(mel):
    if len(mel) < PATCH_SIZE:
        mel = np.pad(mel, ((0, PATCH_SIZE - len(mel)), (0, 0)))
    starts = range(0, len(mel) - PATCH_SIZE + 1, PATCH_HOP)
    return np.stack([mel[s : s + PATCH_SIZE] for s in starts])


def main():
    path, model_dir = sys.argv[1], sys.argv[2]
    top_n = int(sys.argv[3]) if len(sys.argv) > 3 else 10
    top_moods_n = int(sys.argv[4]) if len(sys.argv) > 4 else 3
    # an excerpt: where to start and how long (a 30 s excerpt's embedding is ~0.97
    # cosine to the whole track's, and finds the track itself among others ~95% of the time)
    start = float(sys.argv[5]) if len(sys.argv) > 5 else 0.0
    seconds = float(sys.argv[6]) if len(sys.argv) > 6 else MAX_SECONDS

    with open(os.path.join(model_dir, f"{MODEL}.json")) as f:
        meta = json.load(f)
    classes = meta["classes"]

    options = ort.SessionOptions()
    options.intra_op_num_threads = THREADS
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(
        os.path.join(model_dir, f"{MODEL}.onnx"), options, providers=["CPUExecutionProvider"]
    )
    input_name = session.get_inputs()[0].name

    with open(os.path.join(model_dir, f"{MOOD_HEAD}.json")) as f:
        moods = json.load(f)["classes"]
    mood_head = ort.InferenceSession(
        os.path.join(model_dir, f"{MOOD_HEAD}.onnx"), options, providers=["CPUExecutionProvider"]
    )

    audio = decode(path, start, seconds)
    if len(audio) == 0:
        raise SystemExit("no audio decoded")
    x = patches(melspectrogram(audio))

    predictions, embeddings = [], []
    for i in range(0, len(x), BATCH):
        # the ONNX export names its outputs, unlike the .json (which describes the .pb)
        p, e = session.run(["activations", "embeddings"], {input_name: x[i : i + BATCH]})
        predictions.append(p)
        embeddings.append(e)
    predictions = np.concatenate(predictions)  # T x 400
    embeddings = np.concatenate(embeddings)  # T x 1280

    style_scores = predictions.mean(axis=0)
    embedding = embeddings.mean(axis=0)

    # as Essentia's TensorflowPredict2D: the head scores each window, then the scores
    # are averaged (sigmoids, so moods are not exclusive either)
    mood_scores = mood_head.run(
        ["activations"], {mood_head.get_inputs()[0].name: embeddings.astype(np.float32)}
    )[0].mean(axis=0)
    top_moods = [
        {"mood": moods[i], "score": round(float(mood_scores[i]), 4)}
        for i in np.argsort(-mood_scores)[:top_moods_n]
    ]

    def split(label):
        genre, _, style = label.partition("---")
        return genre, style

    top = np.argsort(-style_scores)[:top_n]
    top_styles = [
        {
            "label": classes[i],
            "genre": split(classes[i])[0],
            "style": split(classes[i])[1],
            "score": round(float(style_scores[i]), 4),
        }
        for i in top
    ]

    json.dump(
        {
            "model": MODEL,
            "patches": int(len(x)),
            "embedding": [round(float(v), 6) for v in embedding],
            "topStyles": top_styles,
            "genre": top_styles[0]["genre"] if top_styles else None,
            "topMoods": top_moods,
            "seconds": round(len(audio) / SAMPLE_RATE, 1),
        },
        sys.stdout,
    )


if __name__ == "__main__":
    main()
