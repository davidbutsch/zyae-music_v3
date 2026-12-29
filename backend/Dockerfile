# syntax=docker/dockerfile:1
# Build context: the monorepo root. The backend serves the built client, so one image holds both.

ARG NODE_VERSION=22

################################################################################
# Build the client (Vite)
FROM docker.io/library/node:${NODE_VERSION}-bookworm-slim AS client-build
WORKDIR /app/client

COPY client/package.json client/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

COPY client/ ./
RUN npm run build

################################################################################
# Build the backend (TypeScript), then drop dev dependencies
FROM docker.io/library/node:${NODE_VERSION}-bookworm-slim AS backend-build
WORKDIR /app/backend

# canvas has no prebuilt binary for linux-arm64 (Raspberry Pi), so it compiles from source there
RUN apt-get update \
    && apt-get install -y --no-install-recommends build-essential python3 pkg-config \
       libcairo2-dev libpango1.0-dev libjpeg-dev libgif-dev librsvg2-dev libpixman-1-dev \
    && rm -rf /var/lib/apt/lists/*

COPY backend/package.json backend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

COPY backend/tsconfig.json ./
COPY backend/src ./src
RUN npm run build && npm prune --omit=dev

################################################################################
# Runtime: Node + Python (ytmusicapi) + yt-dlp + Deno + ffmpeg
FROM docker.io/library/node:${NODE_VERSION}-bookworm-slim AS final

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv ca-certificates \
       libcairo2 libpango-1.0-0 libpangocairo-1.0-0 libjpeg62-turbo libgif7 librsvg2-2 \
    && rm -rf /var/lib/apt/lists/*

# python-shell runs `python3` and yt-dlp looks for deno on PATH, so the venv goes first
ENV VIRTUAL_ENV=/opt/venv
ENV PATH=/opt/venv/bin:$PATH
COPY backend/requirements.txt /tmp/requirements.txt
RUN python3 -m venv /opt/venv \
    && pip install --no-cache-dir -r /tmp/requirements.txt

ENV NODE_ENV=production
WORKDIR /app/backend

COPY --from=backend-build /app/backend/package.json ./
COPY --from=backend-build /app/backend/node_modules ./node_modules
COPY --from=backend-build /app/backend/dist ./dist
# loaded at runtime from ./src/loaders/ytmusicapi/ (relative to the working directory)
COPY backend/src/loaders/ytmusicapi/script.py ./src/loaders/ytmusicapi/script.py
# the audio analysis, run like script.py
COPY backend/src/shared/services/audioAnalysis/analyze.py ./src/shared/services/audioAnalysis/analyze.py
# daily moods: the user's liked tracks grouped by sound (numpy only)
COPY backend/src/shared/services/recommendations/soundClusters.py ./src/shared/services/recommendations/soundClusters.py
# the candidate pool by sound, for radios (numpy only)
COPY backend/src/shared/services/recommendations/soundIndex.py ./src/shared/services/recommendations/soundIndex.py
# Its models (~21 MB), from a local copy in backend/models/ (git-ignored): downloading
# them from essentia.upf.edu on every build failed whenever that site was down. To
# fetch them on a fresh clone, see backend/models/README.md.
COPY backend/models/discogs-effnet/ /opt/models/discogs-effnet/
# finding the person in an artist's photo (daily moods' covers), run like analyze.py
COPY backend/models/u2net/ /opt/models/u2net/
COPY backend/src/shared/services/covers/segment.py ./src/shared/services/covers/segment.py
RUN chmod -R a+rX /opt/models
# the typeface of the generated mix covers
COPY backend/assets ./assets

# served by express; public/ is also read directly for default playlist cover colours
COPY --from=client-build /app/client/dist /app/client/dist
COPY client/public /app/client/public

# downloaded audio lives in a volume; logs are written to ./logs
RUN mkdir -p /media /app/backend/logs && chown -R node:node /media /app/backend/logs
USER node

EXPOSE 8000

CMD ["node", "dist/server.js"]
