"""Shared matching rules for library scans and federated search."""
import re
import unicodedata
from difflib import SequenceMatcher, get_close_matches


def words(text):
    text = unicodedata.normalize("NFKC", text or "").casefold()
    return re.findall(r"[^\W_]+", text) or ([text.strip()] if text.strip() else [])


def key(text):
    return "".join(words(text))


def fields(item):
    return tuple(key(item.get(name)) for name in ("title", "artist", "album"))


def match_level(query, tokens, values):
    title, artist, album = values
    if query == title:
        return 10
    if title and artist and query in (title + artist, artist + title):
        return 11
    if query == artist:
        return 8
    if query in title:
        return 7 if title.startswith(query) else 6
    if len(tokens) > 1 and all(t in title or t in artist for t in tokens):
        return 7 if title in tokens and title else 6
    if query in artist:
        return 5
    if query in album or all(any(t in v for v in values) for t in tokens):
        return 4
    return 0


def library_matches(query, tracks):
    tokens = words(query)
    q = "".join(tokens)
    if not q:
        return tracks
    matches = [t for t in tracks if match_level(q, tokens, fields(t))]
    if matches or not 3 <= len(q) <= 80:
        return matches
    # Use close titles only when literal matching fails. Avoid one-character guesses.
    titles = {}
    for track in tracks:
        titles.setdefault(key(track.get("title")), []).append(track)
    near = get_close_matches(q, titles, n=10, cutoff=0.75)
    return [t for title in near for t in titles[title]][:15]


def rank(query, results, mode):
    tokens = words(query)
    q = "".join(tokens)
    ranked, related, seen = [], [], set()
    for source, items in results.items():
        for pos, item in enumerate(items):
            title, artist, album = fields(item)
            if mode in ("title", "artist"):
                target = title if mode == "title" else artist
                if q not in target:
                    continue
                level = 10 if q == target else 7 if target.startswith(q) else 6
            else:
                level = match_level(q, tokens, (title, artist, album))
            identity = (source, item.get("id"))
            if item.get("id") and identity in seen:
                continue
            seen.add(identity)
            # Keep relevance tiers independent from platform popularity.
            bonus = 25 if source == "local" else 0
            if mode == "all" and len(tokens) > 1 and title and artist and title in tokens and artist in tokens:
                bonus += 15
            if source in ("youtube", "bilibili"):
                bonus -= 10
            if item.get("is_preview") or not item.get("play_url"):
                bonus -= 35
            if item.get("vip_status") in ("vip", "paid"):
                bonus -= 12
            if re.fullmatch(r"用户\d+", artist):
                bonus -= 15
            bonus += min(10, float(item.get("popularity") or 0) / 10)
            bonus -= min(pos, 25)
            if level:
                ranked.append(((level, bonus), item))
            else:
                ratio = SequenceMatcher(None, q[:128], title[:256]).ratio()
                related.append(((ratio, bonus), item))
    ranked.sort(key=lambda entry: entry[0], reverse=True)
    related.sort(key=lambda entry: entry[0], reverse=True)
    return [t for _, t in ranked], [t for _, t in related]
