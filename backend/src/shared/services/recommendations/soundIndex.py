"""
The sound index's space: PCA to 64 dims of the candidate pool's embeddings (see
soundIndex.ts, which gathers the input, and docs/recommendations-experiments.md, 3).

    python3 soundIndex.py <dir>

<dir>/embeddings.f32   one row per pool track: Discogs-EffNet mean embedding, float32 x 1280
Writes, all float32:
<dir>/mean.f32         1280: subtracted from an embedding first
<dir>/components.f32   64 x 1280: then projected on these, and made unit length
<dir>/projected.f32    rows x 64: the pool's own, done already
"""

import os
import sys

import numpy as np

DIMS = 64

folder = sys.argv[1]
raw = np.fromfile(os.path.join(folder, "embeddings.f32"), dtype=np.float32).reshape(-1, 1280)
mean = raw.mean(0)
raw -= mean
# from the covariance (1280 x 1280): much lighter than an SVD of every row
_, vectors = np.linalg.eigh(raw.T @ raw)
components = vectors[:, -DIMS:].T.astype(np.float32)
z = raw @ components.T
z /= np.maximum(np.linalg.norm(z, axis=1, keepdims=True), 1e-9)

mean.astype(np.float32).tofile(os.path.join(folder, "mean.f32"))
components.tofile(os.path.join(folder, "components.f32"))
z.astype(np.float32).tofile(os.path.join(folder, "projected.f32"))
