import sys
import json
from ytmusicapi import YTMusic
from ytmusicapi.navigation import nav, SINGLE_COLUMN_TAB, SECTION_LIST
from ytmusicapi.parsers.browsing import parse_mixed_content

ytmusic = YTMusic()


def search(payload):
    query = payload.get("query")  # Get the 'query' value from payload
    filter_value = payload.get("filter")

    if filter_value is not None:
        result = ytmusic.search(query=query, filter=filter_value)
    else:
        result = ytmusic.search(query=query)
    return result


def getSearchSuggested(payload):
    result = ytmusic.get_search_suggestions(query=payload["query"])
    return result


def getTrack(payload):
    result = ytmusic.get_song(videoId=payload["id"])
    return result


# What a lyrics lookup needs to match a recording: the exact length (get_song has it
# in whole seconds, the watch playlist only as a rounded "4:38"), plus the full artist
# list and the album, which only the watch playlist has.
def getTrackDetails(payload):
    details = ytmusic.get_song(videoId=payload["id"]).get("videoDetails", {})
    watch = ytmusic.get_watch_playlist(videoId=payload["id"], limit=1)
    track = (watch.get("tracks") or [{}])[0]
    return {
        "title": details.get("title") or track.get("title"),
        "artists": [a["name"] for a in track.get("artists") or []]
        or [details.get("author")],
        "album": (track.get("album") or {}).get("name"),
        "duration": int(details.get("lengthSeconds") or 0),
        "videoType": details.get("musicVideoType"),
    }


def getLyrics(payload):
    result = ytmusic.get_lyrics(browseId=payload["id"])
    return result


# print(ytmusic.get_lyrics(browseId="rn4mVQswfNg"))


# Channels that are not full artist profiles (an uploader's channel, such as one a
# music video comes from) have a "visual" header instead of the "immersive" one
# get_artist reads; it has the same fields, so it is read as one.
def _artist_page_request(send):
    def request(endpoint, body, *args, **kwargs):
        response = send(endpoint, body, *args, **kwargs)
        header = response.get("header") or {}
        if "musicVisualHeaderRenderer" in header and "musicImmersiveHeaderRenderer" not in header:
            visual = header["musicVisualHeaderRenderer"]
            visual.setdefault(
                "subscriptionButton",
                {"subscribeButtonRenderer": {"channelId": body.get("browseId"), "subscribed": False}},
            )
            header["musicImmersiveHeaderRenderer"] = visual
        return response

    return request


def getArtist(payload):
    send = ytmusic._send_request
    ytmusic._send_request = _artist_page_request(send)
    try:
        result = ytmusic.get_artist(channelId=payload["id"])
    finally:
        ytmusic._send_request = send
    return result


def getArtistAlbums(payload):
    result = ytmusic.get_artist_albums(
        channelId=payload["id"], params=payload["params"]
    )
    return result


def getAlbum(payload):
    result = ytmusic.get_album(browseId=payload["id"])
    _use_audio_ids(result)
    return result


# Album tracks now come with the ids of music videos (MUSIC_VIDEO_TYPE_OMV) where they
# exist, and for most albums that is every track. Those are a different recording: a
# different length, with intros and scene audio, so lyrics would not line up. The
# album's audio playlist lists the same tracks, in the same order, as audio
# (MUSIC_VIDEO_TYPE_ATV), so their ids are swapped in. The video id is kept as
# "musicVideoId".
def _use_audio_ids(album):
    playlist_id = album.get("audioPlaylistId")
    tracks = album.get("tracks") or []
    if not playlist_id or all(
        t.get("videoType") == "MUSIC_VIDEO_TYPE_ATV" for t in tracks
    ):
        return

    try:
        audio_tracks = ytmusic.get_playlist(playlistId=playlist_id, limit=None)["tracks"]
    except Exception:
        return  # keep the video ids rather than fail the album

    # walk both lists in order, matched by title: the playlist can lack tracks that
    # are unavailable, so positions alone are not enough
    cursor = 0
    for track in tracks:
        match = next(
            (
                i
                for i in range(cursor, len(audio_tracks))
                if audio_tracks[i].get("title") == track.get("title")
            ),
            None,
        )
        if match is None:
            continue  # no audio version: keep the id it came with
        cursor = match + 1

        audio = audio_tracks[match]
        if (
            track.get("videoType") != "MUSIC_VIDEO_TYPE_ATV"
            and audio.get("videoType") == "MUSIC_VIDEO_TYPE_ATV"
            and audio.get("videoId")
        ):
            track["musicVideoId"] = track.get("videoId")
            track["videoId"] = audio["videoId"]
            track["videoType"] = audio["videoType"]


def getPlaylist(payload):
    result = ytmusic.get_playlist(playlistId=payload["id"])
    # newer ytmusicapi leaves "id" empty when fetching the full playlist
    if not result.get("id"):
        result["id"] = payload["id"].removeprefix("VL")
    # Some playlists (ones that list collaborators) come without "author": their
    # owner is in the collaborators line instead ("Name", or "Name and others").
    collaborators = result.get("collaborators") or {}
    if not result.get("author") and collaborators.get("text"):
        result["author"] = {"name": collaborators["text"], "id": None}
    return result


def getWatchlist(payload):
    result = ytmusic.get_watch_playlist(videoId=payload["id"], radio=True, limit=50)
    return result


def getTrackRelated(payload):
    result = ytmusic.get_song_related(browseId=payload["id"])
    return result


# The US chart's "artists" section now lists albums, and ytmusicapi keeps only the first word
# of the line under each entry (meant for "9.62M subscribers"), cutting artist names short.
# Keep the full line as "subtitle" alongside what ytmusicapi returns.
import ytmusicapi.mixins.charts as _charts
from ytmusicapi.parsers._utils import get_flex_column_item

_parse_chart_artist = _charts.parse_chart_artist


def _parse_chart_entry(data):
    parsed = _parse_chart_artist(data)
    item = get_flex_column_item(data, 1)
    runs = nav(item, ["text", "runs"], True) if item else None
    parsed["subtitle"] = "".join(run["text"] for run in runs) if runs else None
    return parsed


_charts.parse_chart_artist = _parse_chart_entry


def getCharts(payload):
    result = ytmusic.get_charts(country="US")
    return result


def getExplore(payload):
    result = ytmusic.get_explore()
    return result


def getMoodCategories(payload):
    result = ytmusic.get_mood_categories()
    return result


# Rebuilds the locally patched get_mood_playlists the app was written against
# (the patch lived in site-packages and was lost): titled rows like Tracks/Albums/Community playlists
def getMoodContent(payload):
    response = ytmusic._send_request(
        "browse",
        {"browseId": "FEmusic_moods_and_genres_category", "params": payload["params"]},
    )
    result = {
        "title": nav(response, ["header", "musicHeaderRenderer", "title", "runs", 0, "text"], True),
        "rows": parse_mixed_content(nav(response, SINGLE_COLUMN_TAB + SECTION_LIST)),
    }
    return result


while True:
    input = sys.stdin.readline()
    data = json.loads(input)

    result = {}

    response = {}
    response["hash"] = data["requestHash"]

    # report failures back instead of crashing, which left the request hanging forever
    try:
        result = locals()[data["action"]](data["payload"])
        response["data"] = result
    except Exception as e:
        print(f"{data['action']} failed: {e!r}", file=sys.stderr)
        response["error"] = repr(e)

    print(json.dumps(response))
