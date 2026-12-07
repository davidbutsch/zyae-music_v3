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


def getSong(payload):
    result = ytmusic.get_song(videoId=payload["id"])
    return result


def getLyrics(payload):
    result = ytmusic.get_lyrics(browseId=payload["id"])
    return result


# print(ytmusic.get_lyrics(browseId="rn4mVQswfNg"))


def getArtist(payload):
    result = ytmusic.get_artist(channelId=payload["id"])
    return result


def getArtistAlbums(payload):
    result = ytmusic.get_artist_albums(
        channelId=payload["id"], params=payload["params"]
    )
    return result


def getAlbum(payload):
    result = ytmusic.get_album(browseId=payload["id"])
    return result


def getPlaylist(payload):
    result = ytmusic.get_playlist(playlistId=payload["id"])
    # newer ytmusicapi leaves "id" empty when fetching the full playlist
    if not result.get("id"):
        result["id"] = payload["id"].removeprefix("VL")
    return result


def getWatchlist(payload):
    result = ytmusic.get_watch_playlist(videoId=payload["id"], radio=True, limit=50)
    return result


def getSongRelated(payload):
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


def getMoodCategories(payload):
    result = ytmusic.get_mood_categories()
    return result


# Rebuilds the locally patched get_mood_playlists the app was written against
# (the patch lived in site-packages and was lost): titled rows like Songs/Albums/Community playlists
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
