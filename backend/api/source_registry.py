"""Canonical source-name handling shared by scrapers and reading services."""

import importlib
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


# One active-source registry for metadata and scraper class loading.
SOURCE_DEFINITIONS = {
    "asura": {
        "name": "AsuraScans",
        "base_url": "https://asurascans.com",
        "is_active": True,
        "scraper": ("api.scrapers.asura", "AsuraScraper"),
        "version": "1.4",
        "lang": "en",
        "icon_url": "https://asurascans.com/favicon.ico",
    },
    "flamecomics": {
        "name": "FlameComics",
        "base_url": "https://flamecomics.xyz",
        "is_active": True,
        "scraper": ("api.scrapers.flamecomics", "FlameComicsScraper"),
        "version": "2.0",
        "lang": "en",
        "icon_url": "https://flamecomics.xyz/favicon.ico",
    },
    "manhuaus": {
        "name": "ManhuaUS",
        "base_url": "https://manhuaus.club",
        "is_active": True,
        "scraper": ("api.scrapers.manhuaus", "ManhuaUSScraper"),
        "version": "1.0",
        "lang": "en",
        "icon_url": "https://manhuaus.club/favicon.ico",
    },
    "thunderscans": {
        "name": "Thunder Scans",
        "base_url": "https://en-thunderscans.com",
        "is_active": True,
        "scraper": ("api.scrapers.thunderscans", "ThunderScansScraper"),
        "version": "1.0",
        "lang": "en",
        "icon_url": "https://en-thunderscans.com/favicon.ico",
    },
    "vortexscans": {
        "name": "Vortex Scans",
        "base_url": "https://vortexscans.org",
        "is_active": True,
        "scraper": ("api.scrapers.vortexscans", "VortexScansScraper"),
        "version": "1.0",
        "lang": "en",
        "icon_url": "https://vortexscans.org/favicon.ico",
    },
}


def get_scraper_class(source_name):
    """Load the registered scraper class for one canonical source key."""
    source_key = normalize_source_name(source_name)
    definition = SOURCE_DEFINITIONS.get(source_key)
    if not definition or not definition.get("is_active", True):
        return None

    module_name, class_name = definition["scraper"]
    module = importlib.import_module(module_name)
    return getattr(module, class_name)


def normalize_source_name(source_name):
    """Return the scraper key for UI labels, DB names, and API aliases."""
    if not source_name:
        return ""
    compact_name = re.sub(r"[^a-z0-9]", "", str(source_name).lower())
    return SOURCE_ALIASES.get(compact_name, compact_name)
