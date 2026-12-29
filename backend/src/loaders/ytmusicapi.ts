import { Logger } from "./logger";
import { PythonShell } from "python-shell";
import hash from "object-hash";

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 3000;

type Request = {
  action: string;
  payload: any;
};

class YTMusic {
  private pyShell: PythonShell | undefined;
  // Responses are reused for a while instead of forever: radios, artists' releases
  // and new releases change, and the recommendations read them again to stay fresh.
  private cachedResponses = new Map<string, { data: any; at: number }>();

  constructor() {
    this.init();
  }

  private init() {
    this.pyShell = new PythonShell("script.py", {
      scriptPath: "./src/loaders/ytmusicapi/",
      pythonOptions: ["-u"],
    });

    this.pyShell.on("stderr", (err) => {
      Logger.error(err);
    });

    this.pyShell.on("close", () => {
      Logger.info("Restarting pyShell process");
      this.pyShell?.kill();
      this.init();
    });
  }

  private cache(response: any) {
    this.cachedResponses.delete(response.hash);
    this.cachedResponses.set(response.hash, {
      data: response.data,
      at: Date.now(),
    });
    // oldest first (Map keeps insertion order)
    while (this.cachedResponses.size > CACHE_MAX_ENTRIES)
      this.cachedResponses.delete(this.cachedResponses.keys().next().value!);
  }

  sendRequest(request: Request): Promise<any> {
    return new Promise((resolve, reject) => {
      const requestHash = hash(request);

      const cached = this.cachedResponses.get(requestHash);

      if (cached && Date.now() - cached.at < CACHE_TTL_MS)
        return resolve(cached.data);

      this.pyShell?.send(JSON.stringify({ ...request, requestHash }));

      const onMessage = async (raw: any) => {
        try {
          const response = JSON.parse(raw);
          if (response.hash == requestHash && response.error) {
            this.pyShell?.off("message", onMessage);
            reject(new Error(response.error));
          } else if (response.hash == requestHash) {
            resolve(response.data);
            this.cache(response);
            this.pyShell?.off("message", onMessage);
          }
        } catch (err) {
          this.pyShell?.off("message", onMessage);
          reject(err);
        }
      };

      this.pyShell?.on("message", onMessage);
    });
  }

  async search(query: string, filter?: string): Promise<any> {
    const request = {
      action: "search",
      payload: { query, filter },
    };

    return this.sendRequest(request);
  }

  async getSearchSuggested(query: string): Promise<any> {
    const request = {
      action: "getSearchSuggested",
      payload: { query },
    };

    return this.sendRequest(request);
  }

  async getTrack(trackId: string): Promise<any> {
    const request = {
      action: "getTrack",
      payload: { id: trackId },
    };

    return this.sendRequest(request);
  }

  async getTrackDetails(trackId: string): Promise<{
    title: string;
    artists: string[];
    album: string | null;
    duration: number;
    videoType: string | null;
  }> {
    const request = {
      action: "getTrackDetails",
      payload: { id: trackId },
    };

    return this.sendRequest(request);
  }

  async getLyrics(trackId: string): Promise<any> {
    const request = {
      action: "getLyrics",
      payload: { id: trackId },
    };

    return this.sendRequest(request);
  }

  async getArtist(artistId: string): Promise<any> {
    const request = {
      action: "getArtist",
      payload: { id: artistId },
    };

    return this.sendRequest(request);
  }

  async getArtistAlbums(channelId: string, params: string): Promise<any> {
    const request = {
      action: "getArtistAlbums",
      payload: { id: channelId, params },
    };

    return this.sendRequest(request);
  }

  async getAlbum(albumId: string): Promise<any> {
    const request = {
      action: "getAlbum",
      payload: { id: albumId },
    };

    return this.sendRequest(request);
  }

  async getPlaylist(playlistId: string): Promise<any> {
    const request = {
      action: "getPlaylist",
      payload: { id: playlistId },
    };

    return this.sendRequest(request);
  }

  async getWatchlist(trackId: string): Promise<any> {
    const request = {
      action: "getWatchlist",
      payload: { id: trackId },
    };

    return this.sendRequest(request);
  }

  async getTrackRelated(browseId: string): Promise<any> {
    const request = {
      action: "getTrackRelated",
      payload: { id: browseId },
    };

    return this.sendRequest(request);
  }

  async getCharts(): Promise<any> {
    const request = {
      action: "getCharts",
      payload: {},
    };

    return this.sendRequest(request);
  }

  async getExplore(): Promise<any> {
    const request = {
      action: "getExplore",
      payload: {},
    };

    return this.sendRequest(request);
  }

  async getMoodCategories(): Promise<any> {
    const request = {
      action: "getMoodCategories",
      payload: {},
    };

    return this.sendRequest(request);
  }

  async getMoodContent(params: string): Promise<any> {
    const request = {
      action: "getMoodContent",
      payload: { params },
    };

    return this.sendRequest(request);
  }
}

export var ytMusic: YTMusic;

export const ytMusicLoader = () => {
  ytMusic = new YTMusic();
};
