"""Build a source archive or collect the files required by the macOS app."""
import argparse
import shutil
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RUNTIME = ("backend/**/*.py", "frontend/index.html", "frontend/js/**/*.js",
           "frontend/styles/*.css", "frontend/assets/*.svg", "frontend/js/vendor/Three-LICENSE.txt")
SOURCE = RUNTIME + (
    "README.md", "CHANGELOG.md", "macos/requirements.txt", ".env.example", "CONTRIBUTING.md", "LICENSE", "LICENSE.md", "LICENSE.txt",
    ".gitignore", ".editorconfig", "Vinora.command", "frontend/package.json", "config.example.json",
    "docs/**/*.md", "macos/*.swift", "macos/*.sh", "macos/*.py", "macos/Info.plist",
    "scripts/*.py", "tests/*.py", "tests/*.js",
)


def collect(patterns):
    paths = set()
    for pattern in patterns:
        for path in ROOT.glob(pattern):
            relative = path.relative_to(ROOT)
            if any(part.startswith(".") or part in ("node_modules", "__pycache__")
                   for part in relative.parent.parts):
                continue
            if path.name.startswith(".") and path.name not in (".editorconfig", ".gitignore", ".env.example"):
                continue
            if path.is_file() and path.resolve() == path:
                paths.add(relative)
    return sorted(paths)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--resources", type=Path, help="Copy runtime files to an app bundle")
    args = parser.parse_args()
    if args.resources:
        for path in collect(RUNTIME):
            if path.parts[0] != "frontend":
                continue
            target = args.resources / path
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / path, target)
        return
    output = ROOT / "dist" / "Vinora-source.zip"
    output.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        for path in collect(SOURCE):
            archive.write(ROOT / path, Path("Vinora") / path)
    print(output)


if __name__ == "__main__":
    main()
