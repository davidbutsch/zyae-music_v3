"""Finds the person (the main subject) in a photo, for the daily moods' covers.

Reads a 320x320 RGB image (raw bytes) on stdin and writes its mask: 320x320 bytes,
255 where the subject is. Model: U^2-Net small (u2netp.onnx), its path the first
argument.
"""

import sys

import numpy as np
import onnxruntime as ort

SIZE = 320


def _shift_max(a, r):
    """the largest value within r pixels (a square), for each pixel"""
    padded = np.pad(a, r, mode="edge")
    out = a.copy()
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out = np.maximum(out, padded[r + dy : r + dy + a.shape[0], r + dx : r + dx + a.shape[1]])
    return out


def close_holes(mask, r):
    """fills small gaps inside the subject (a headband's stripes): grow, then shrink"""
    grown = _shift_max(mask, r)
    return 1 - _shift_max(1 - grown, r)


def main():
    model = sys.argv[1]
    data = sys.stdin.buffer.read()
    image = np.frombuffer(data, dtype=np.uint8).reshape(SIZE, SIZE, 3).astype(np.float32)
    image /= max(float(image.max()), 1.0)
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    tensor = ((image - mean) / std).transpose(2, 0, 1)[None].astype(np.float32)

    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    session = ort.InferenceSession(model, options, providers=["CPUExecutionProvider"])
    out = session.run(None, {session.get_inputs()[0].name: tensor})[0][0, 0]
    low, high = float(out.min()), float(out.max())
    mask = (out - low) / max(high - low, 1e-6)
    mask = close_holes(mask, 3)
    # firm: the model is unsure at hair and soft edges (greys), which drawn over the
    # words would leave the person see-through there
    t = np.clip((mask - 0.25) / (0.6 - 0.25), 0, 1)
    mask = t * t * (3 - 2 * t)
    sys.stdout.buffer.write((mask * 255).clip(0, 255).astype(np.uint8).tobytes())


if __name__ == "__main__":
    main()
