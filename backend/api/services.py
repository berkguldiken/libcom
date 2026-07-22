from .models import Source
from .scrapers import get_scraper
from .source_registry import SOURCE_DEFINITIONS, normalize_source_name
from .manga_sync import refresh_existing_manga, sync_manga_details as _sync_manga_details
import logging

logger = logging.getLogger(__name__)


def get_source_record(source_name):
    """Resolve one DB source row regardless of its legacy display name."""
    source_key = normalize_source_name(source_name)
    source_data = SOURCE_DEFINITIONS.get(source_key)
    if not source_data:
        return None

    matching_sources = [
        source for source in Source.objects.all()
        if normalize_source_name(source.name) == source_key
    ]
    source = next(
        (item for item in matching_sources if item.name == source_data["name"]),
        None,
    ) or (matching_sources[0] if matching_sources else None)

    if source is None:
        source = Source.objects.create(
            name=source_data["name"],
            base_url=source_data["base_url"],
            icon_url=source_data.get("icon_url"),
            version=source_data.get("version", "1.0.0"),
            lang=source_data.get("lang", "en"),
        )
    return source

def search_remote_manga(source_name, query):
    scraper = get_scraper(source_name)
    if not scraper:
        logger.error(f"No scraper found for {source_name}")
        return []
    
    return scraper.search(query)

def sync_manga_details(source_name, manga_url, external_id=None):
    """Compatibility wrapper for the canonical manga sync service."""
    return _sync_manga_details(source_name, manga_url, external_id)

def get_chapter_images(source_name: str, chapter_url: str):
    scraper = get_scraper(source_name)
    if not scraper:
        logger.error(f"No scraper found for {source_name}")
        return []
    
    return scraper.get_chapter_images(chapter_url)
