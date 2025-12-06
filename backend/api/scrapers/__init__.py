from .base import BaseScraper
from .asura import AsuraScraper
# from .aquamanga import AquaMangaScraper  # Disabled - Cloudflare blocking
from .flamecomics import FlameComicsScraper
from .manhuaus import ManhuaUSScraper
from .thunderscans import ThunderScansScraper
from .vortexscans import VortexScansScraper

SCRAPERS = {
    'asura': AsuraScraper,
    # 'aquamanga': AquaMangaScraper,  # Disabled - Cloudflare blocking
    'flamecomics': FlameComicsScraper,
    'manhuaus': ManhuaUSScraper,
    'thunderscans': ThunderScansScraper,
    'vortexscans': VortexScansScraper,
}

# Alias mapping for shorter names
SOURCE_ALIASES = {
    'flame': 'flamecomics',
    'flame comics': 'flamecomics',
    # 'aqua': 'aquamanga',  # Disabled
    'manhua': 'manhuaus',
    'thunder': 'thunderscans',
    'vortex': 'vortexscans',
    'asurascans': 'asura',
}

def get_scraper(source_name):
    # Normalize to lowercase
    source_name = source_name.lower() if source_name else ''
    
    # Check if it's an alias and resolve to actual name
    actual_name = SOURCE_ALIASES.get(source_name, source_name)
    
    scraper_class = SCRAPERS.get(actual_name)
    if scraper_class:
        return scraper_class()
    return None
