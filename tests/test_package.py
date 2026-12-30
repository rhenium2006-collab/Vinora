"""Verify that a fresh checkout and the packaged player use the same resources."""
import re
import unittest
from pathlib import Path

from scripts.package_source import ROOT, RUNTIME, SOURCE, collect


class PackageTest(unittest.TestCase):
    def test_frontend_dependencies(self):
        runtime = set(collect(RUNTIME))
        html = (ROOT / "frontend/index.html").read_text()
        for url in re.findall(r'(?:href|src)="/((?:styles|js|assets)/[^"]+)"', html):
            self.assertIn(Path("frontend") / url, runtime)

        for path in runtime:
            if path.suffix not in (".css", ".js") or path.name == "three.module.min.js":
                continue
            source = (ROOT / path).read_text()
            urls = re.findall(r'''(?:from\s+|import\s+|url\()["'](\.{1,2}/[^"']+)["']''', source)
            for url in urls:
                dependency = (ROOT / path.parent / url).resolve().relative_to(ROOT)
                self.assertIn(dependency, runtime, f"{path} references {url}")

    def test_source_boundary(self):
        files = set(collect(SOURCE))
        self.assertTrue(set(collect(RUNTIME)) <= files)
        for required in ("README.md", "macos/Info.plist", "tests/search_ui.js",
                         "scripts/package_source.py", "backend/server.py", "frontend/js/main.js"):
            self.assertIn(Path(required), files)
        for path in files:
            self.assertFalse({"data", "dist", "__pycache__", ".git"} & set(path.parts))
            self.assertNotIn(path.name, {"config.json", "library.json", ".DS_Store"})
            self.assertFalse(any(part.endswith(".app") for part in path.parts))
