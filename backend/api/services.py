from .models import Source
from .scrapers import get_scraper
from .source_registry import normalize_source_name
from .manga_sync import refresh_existing_manga, sync_manga_record
import logging

logger = logging.getLogger(__name__)


def get_source_record(source_name):
    """Resolve one DB source row regardless of its legacy display name."""
    scraper = get_scraper(source_name)
    source_key = normalize_source_name(source_name)
    if not source_key:
        return None

    matching_sources = [
        source for source in Source.objects.all()
        if normalize_source_name(source.name) == source_key
    ]
    source = next((item for item in matching_sources if item.name == source_key), None)
    source = source or (matching_sources[0] if matching_sources else None)

    if source is None:
        source = Source.objects.create(
            name=source_key,
            base_url=scraper.base_url if scraper else 'https://example.com'
        )
    return source

def search_remote_manga(source_name, query):
    scraper = get_scraper(source_name)
    if not scraper:
        logger.error(f"No scraper found for {source_name}")
        return []
    
    return scraper.search(query)

def sync_manga_details(source_name, manga_url, external_id=None):
    scraper = get_scraper(source_name)
    if not scraper:
        logger.error(f"No scraper found for {source_name}")
        return None

    logger.info(f"Fetching manga details from {source_name}: {manga_url}")
    details = scraper.get_manga_details(manga_url)
    if not details:
        logger.error(f"Scraper returned None for {manga_url}")
        return None
    
    logger.info(f"Got details: title={details.get('title')}, chapters={len(details.get('chapters', []))}")

    source = get_source_record(source_name)
    if source is None:
        logger.error(f"Source {source_name} does not exist in scrapers")
        return None

    return sync_manga_record(
        source,
        details,
        requested_external_id=external_id or details.get('external_id') or manga_url,
    )

def get_chapter_images(source_name: str, chapter_url: str):
    scraper = get_scraper(source_name)
    if not scraper:
        logger.error(f"No scraper found for {source_name}")
        return []
    
    return scraper.get_chapter_images(chapter_url)
