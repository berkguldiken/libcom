"""Canonical source-name handling shared by scrapers and reading services."""

import re


SOURCE_ALIASES = {
    "asura": "asura",
    "asurascans": "asura",
    "manhua": "manhuaus",
    "manhuaus": "manhuaus",
    "flame": "flamecomics",
    "flamecomics": "flamecomics",
    "thunder": "thunderscans",
    "thunderscans": "thunderscans",
    "vortex": "vortexscans",
    "vortexscans": "vortexscans",
    "aqua": "aquamanga",
    "aquamanga": "aquamanga",
}


def normalize_source_name(source_name):
    """Return the scraper key for UI labels, DB names, and API aliases."""
    if not source_name:
        return ""
    compact_name = re.sub(r"[^a-z0-9]", "", str(source_name).lower())
    return SOURCE_ALIASES.get(compact_name, compact_name)
