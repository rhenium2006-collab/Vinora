import unittest
from unittest.mock import Mock, patch

from backend import search
from backend.api import catalog


def song(title="晴天", artist="周杰伦", source="qq", **attrs):
    return dict(title=title, artist=artist, source=source, id=source + title + artist,
                play_url="mock", **attrs)


class SearchTest(unittest.TestCase):
    def test_combined(self):
        original = song()
        candidates = [song("晴天 (Live)"), song("晴天", "其他"), original]
        for query in ("晴天 周杰伦", "周杰伦－晴天", "周杰伦晴天", "周杰伦　晴天"):
            direct, related = search.rank(query, {"qq": candidates}, "all")
            self.assertEqual(direct[0], original)
            self.assertIn(original, search.library_matches(query, candidates))
            self.assertIn(candidates[1], related)

    def test_normalize_and_modes(self):
        tracks = {"qq": [song("ＨＥＬＬＯ！", "Adele"), song("Adele", "Hello")]}
        for mode, artist in (("artist", "Adele"), ("title", "Hello")):
            hits, related = search.rank("adele", tracks, mode)
            self.assertEqual([t["artist"] for t in hits], [artist])
            self.assertFalse(related)
        self.assertEqual(search.key("ＨＥＬＬＯ！"), "hello")

    def test_quality_and_versions(self):
        tracks = {"apple": [song(source="apple", is_preview=True)],
                  "local": [song(source="local")],
                  "qq": [song("晴天 (Live)"), song(), song()]}
        hits, _ = search.rank("晴天", tracks, "all")
        self.assertEqual([t["source"] for t in hits], ["local", "qq", "apple", "qq"])
        self.assertEqual(search.rank("晴天 live", tracks, "all")[0][0]["title"], "晴天 (Live)")

    def test_fuzzy(self):
        self.assertEqual(search.library_matches("yelow", [song("Yellow")]), [song("Yellow")])
        self.assertFalse(search.library_matches("雪", [song()]))

    @patch.object(catalog.qq_music, "search", return_value=[song()])
    @patch.object(catalog.bilibili, "search", side_effect=TimeoutError("mock"))
    def test_partial_response(self, *mocks):
        handler = Mock()
        with patch.object(catalog, "_SEARCH_CACHE", {}):
            catalog.get_search(handler, {"q": ["晴天"], "sources": ["qq,bilibili"]}, {})
            payload = handler._send_json.call_args.args[0]
            self.assertEqual(payload["unavailable"], ["bilibili"])
            self.assertEqual(payload["counts"], {"qq": 1})
            self.assertFalse(catalog._SEARCH_CACHE)
