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


# Runtime source metadata. Scraper classes remain registered in
# api.scrapers; this table owns the values used to initialize Source rows.
SOURCE_DEFINITIONS = {
    "asura": {
        "name": "AsuraScans",
        "base_url": "https://asurascans.com",
        "version": "1.4",
        "lang": "en",
        "icon_url": "https://asurascans.com/favicon.ico",
    },
    "flamecomics": {
        "name": "FlameComics",
        "base_url": "https://flamecomics.xyz",
        "version": "2.0",
        "lang": "en",
        "icon_url": "https://flamecomics.xyz/favicon.ico",
    },
    "manhuaus": {
        "name": "ManhuaUS",
        "base_url": "https://manhuaus.club",
        "version": "1.0",
        "lang": "en",
        "icon_url": "https://manhuaus.club/favicon.ico",
    },
    "thunderscans": {
        "name": "Thunder Scans",
        "base_url": "https://en-thunderscans.com",
        "version": "1.0",
        "lang": "en",
        "icon_url": "https://en-thunderscans.com/favicon.ico",
    },
    "vortexscans": {
        "name": "Vortex Scans",
        "base_url": "https://vortexscans.org",
        "version": "1.0",
        "lang": "en",
        "icon_url": "https://vortexscans.org/favicon.ico",
    },
}


def normalize_source_name(source_name):
    """Return the scraper key for UI labels, DB names, and API aliases."""
    if not source_name:
        return ""
    compact_name = re.sub(r"[^a-z0-9]", "", str(source_name).lower())
    return SOURCE_ALIASES.get(compact_name, compact_name)
