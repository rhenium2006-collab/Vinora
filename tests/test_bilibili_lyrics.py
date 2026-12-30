import unittest
from unittest.mock import patch

from backend import lyrics_service as lyrics


class BilibiliLyricsTest(unittest.TestCase):
    def test_manual_search_uses_song_title_and_skips_uploader(self):
        with patch.object(lyrics.netease, "search", return_value=[]) as ne, \
             patch.object(lyrics.qq_music, "search", return_value=[]) as qq, \
             patch.object(lyrics, "search_lrclib", return_value=[
                 {"title": "Other", "lrc": "ignored"},
                 {"title": "Example", "lrc": "fixture"},
             ]) as lib:
            for title in ("【现场】《Example》高清版", "[4K] Example Official Music Video"):
                result = lyrics.search_lyrics(title, "Uploader", "bilibili")
                self.assertEqual(result["best"]["lrc"], "fixture")
                self.assertEqual(ne.call_args.args[0], "Example")
                self.assertEqual(qq.call_args.args[0], "Example")
                lib.assert_called_with("Example", "")

    def test_local_only_does_not_search_online(self):
        with patch.object(lyrics, "ThreadPoolExecutor") as pool:
            lyrics.search_lyrics("Example", source="bilibili", local_only=True)
            pool.assert_not_called()
