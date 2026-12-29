"""
Daily moods: each user's liked tracks grouped by how they sound, and for each group the
candidate-pool tracks to play with it (see dailyMoods.ts, which gathers the input and
makes the playlists, and docs/recommendations-experiments.md, sections 6 and 8).

    python3 soundClusters.py <dir>

<dir>/embeddings.f32  every row's Discogs-EffNet mean embedding, float32, rows x 1280:
                      first the liked tracks of every user, then the pool
<dir>/input.json      {"likedRows": n, "pool": {"artist": [key per pool row]},
                       "users": [{"userId", "liked": [rows], "exclude": [pool rows],
                                  "known": [pool rows by artists the user knows],
                                  "penalize": [pool rows to play down]}],
                       "settings": {...}}

Writes JSON to stdout: per user, the clusters (members, most typical first) and the
picks of each (pool rows, spread out), or no clusters when the liked tracks don't hold
enough well-separated groups.

1. PCA to 64 dims over everything (liked and pool), centred, then unit length: cosine.
2. k-means (spherical, k-means++, best of several starts) on each user's liked tracks.
   k: the largest from 2 to MAX_K whose clusters all have MIN_SIZE tracks or more and
   whose silhouette is MIN_SILHOUETTE or more (the clusters are distinct enough).
3. Each pool track goes to the cluster it is nearest to, so moods don't share tracks.
   Each cluster's picks come from its NEAREST pool tracks, chosen by maximal marginal
   relevance (near the cluster's centre, but not near the picks so far) so a mood
   spans its side of the user's taste instead of bunching at its middle; at most
   PER_ARTIST per artist; alternately by artists new to the user and known ones.
"""

import json
import os
import sys

import numpy as np

DIMS = 64
RESTARTS = 10


def unit(x):
    return x / np.maximum(np.linalg.norm(x, axis=-1, keepdims=True), 1e-9)


def kmeans(x, k, seed, iters=100):
    rng = np.random.default_rng(seed)
    centres = x[[rng.integers(len(x))]]
    for _ in range(k - 1):  # k-means++
        dist = np.maximum(1 - (x @ centres.T).max(1), 0) ** 2
        p = dist / dist.sum() if dist.sum() > 0 else None
        centres = np.vstack([centres, x[rng.choice(len(x), p=p)]])
    for _ in range(iters):
        a = np.argmax(x @ centres.T, 1)
        new = unit(np.array([x[a == j].mean(0) if (a == j).any() else centres[j] for j in range(k)]))
        if np.allclose(new, centres):
            break
        centres = new
    a = np.argmax(x @ centres.T, 1)
    return centres, a, float((x * centres[a]).sum(1).mean())


def silhouette(x, a):
    d = 1 - x @ x.T
    scores = []
    for i in range(len(x)):
        same = a == a[i]
        same[i] = False
        if not same.any():
            scores.append(0.0)
            continue
        inside = d[i, same].mean()
        nearest = min(d[i, a == j].mean() for j in set(a.tolist()) if j != a[i])
        scores.append((nearest - inside) / max(inside, nearest))
    return float(np.mean(scores))


def choose_clusters(x, s):
    best = None
    for k in range(2, s["maxK"] + 1):
        if len(x) < k * s["minSize"]:
            break
        centres, a, _ = max((kmeans(x, k, seed) for seed in range(RESTARTS)), key=lambda r: r[2])
        if np.bincount(a, minlength=k).min() < s["minSize"]:
            continue
        sil = silhouette(x, a)
        if sil >= s["minSilhouette"]:
            best = (k, centres, a, sil)
    return best


def pick(cands, rel, z, artist, known, penalize, s):
    """Maximal marginal relevance over the candidates (pool rows), alternating new and
    known artists, at most PER_ARTIST tracks each."""
    relevance = rel - np.where(np.isin(cands, penalize), s["penalty"], 0.0)
    order = np.argsort(-relevance)[: s["nearest"]]
    cands, relevance = cands[order], relevance[order]
    vectors = z[cands]
    is_known = np.isin(cands, known)
    chosen, per_artist = [], {}
    closest = np.full(len(cands), -1.0)  # similarity to the nearest pick so far
    available = np.ones(len(cands), bool)
    while len(chosen) < s["picks"] and available.any():
        score = s["mmr"] * relevance - (1 - s["mmr"]) * np.maximum(closest, 0)
        want_new = len(chosen) % 2 == 0
        for group in (is_known != want_new, np.ones(len(cands), bool)):
            ok = available & group
            if ok.any():
                i = int(np.argmax(np.where(ok, score, -np.inf)))
                break
        available[i] = False
        key = artist[cands[i]]
        if per_artist.get(key, 0) >= s["perArtist"]:
            continue
        per_artist[key] = per_artist.get(key, 0) + 1
        chosen.append(i)
        closest = np.maximum(closest, vectors @ vectors[i])
    return [{"row": int(cands[i]), "sim": round(float(relevance[i]), 4)} for i in chosen]


def main():
    folder = sys.argv[1]
    meta = json.load(open(os.path.join(folder, "input.json")))
    s = meta["settings"]
    raw = np.fromfile(os.path.join(folder, "embeddings.f32"), dtype=np.float32).reshape(-1, 1280)
    liked_rows = meta["likedRows"]
    artist = meta["pool"]["artist"]

    centred = raw - raw.mean(0)
    _, sv, vt = np.linalg.svd(centred, full_matrices=False)
    z = unit(centred @ vt[:DIMS].T)
    pool_z = z[liked_rows:]
    variance = float((sv[:DIMS] ** 2).sum() / (sv ** 2).sum())

    out = {"variance": round(variance, 3), "users": []}
    for user in meta["users"]:
        liked = np.array(user["liked"], dtype=int)
        found = choose_clusters(z[liked], s) if len(liked) >= 2 * s["minSize"] else None
        if not found:
            out["users"].append({"userId": user["userId"], "clusters": []})
            continue
        k, centres, a, sil = found
        exclude = np.array(user["exclude"], dtype=int)
        allowed = np.setdiff1d(np.arange(len(pool_z)), exclude)
        sims = pool_z[allowed] @ centres.T
        nearest = np.argmax(sims, 1)
        clusters = []
        for j in range(k):
            members = liked[a == j]
            typical = members[np.argsort(-(z[members] @ centres[j]))]
            mine = nearest == j
            picks = pick(allowed[mine], sims[mine, j], pool_z, artist,
                         np.array(user["known"], dtype=int), np.array(user["penalize"], dtype=int), s)
            clusters.append({"members": typical.tolist(), "picks": picks})
        out["users"].append({"userId": user["userId"], "k": k, "silhouette": round(sil, 3), "clusters": clusters})
    json.dump(out, sys.stdout)


if __name__ == "__main__":
    main()
