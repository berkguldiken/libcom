"""Helpers for finding a source's current identity for an existing manga row."""

import logging
import re
from difflib import SequenceMatcher
from urllib.parse import urlsplit


logger = logging.getLogger(__name__)


def normalize_title(value):
    """Normalize punctuation and spacing for conservative title matching."""
    return re.sub(r"[^a-z0-9]+", " ", (value or "").lower()).strip()


def is_legacy_source_url(source_name, url):
    """Identify URLs known to predate the current source domains/layouts."""
    source = (source_name or "").lower()
    parts = urlsplit(url or "")
    host = parts.netloc.lower()
    path = parts.path.lower()

    if source in {"asura", "asurascans"}:
        return host in {"asuracomic.net", "www.asuracomic.net"} or "/series/" in path
    if source in {"manhua", "manhuaus"}:
        return host in {"manhuaus.com", "www.manhuaus.com"}
    return False


def find_current_source_result(scraper, title):
    """Find the best current search result for a legacy title."""
    if not title:
        return None

    try:
        results = scraper.search(title) or []
    except Exception:
        logger.exception("Source search failed while repairing %s", title)
        return None

    wanted = normalize_title(title)
    scored = []
    for result in results:
        candidate_title = normalize_title(result.get("title"))
        candidate_url = result.get("url")
        if not candidate_title or not candidate_url:
            continue
        score = 1.0 if candidate_title == wanted else SequenceMatcher(
            None, wanted, candidate_title
        ).ratio()
        scored.append((score, result))

    if not scored:
        return None

    score, result = max(scored, key=lambda item: item[0])
    if score < 0.82:
        logger.warning("No safe title match for %s; best score was %.2f", title, score)
        return None
    return result
