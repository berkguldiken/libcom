from .base import BaseScraper
from api.source_registry import SOURCE_ALIASES, normalize_source_name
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

def get_scraper(source_name):
    actual_name = normalize_source_name(source_name)
    
    scraper_class = SCRAPERS.get(actual_name)
    if scraper_class:
        return scraper_class()
    return None
