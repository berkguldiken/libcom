from .models import Manga, Chapter, Source
from .scrapers import get_scraper
from .source_registry import normalize_source_name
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

    from django.db import transaction

    # Create or Update Manga
    with transaction.atomic():
        manga, created = Manga.objects.update_or_create(
            source=source,
            external_id=external_id or details.get('external_id') or manga_url,
            defaults={
                'title': details['title'],
                'description': details['description'],
                'cover_image': details['cover_image'],
                'url': details.get('url') or manga_url,
                'author': details['author'],
                'status': details['status'],
            }
        )

        # Create or Update Chapters (Bulk Operation)
        existing_chapters = {c.external_id: c for c in Chapter.objects.filter(manga=manga)}
        to_create = []
        to_update = []
        
        for chap in details['chapters']:
            published_at = chap.get('published_at')
            published_at_str = chap.get('published_at_str')
            
            # Calculate number_value for sorting
            import re
            try:
                # Extract leading number (integer or float)
                match = re.search(r"(\d+(\.\d+)?)", chap['number'])
                if match:
                    number_value = float(match.group(1))
                else:
                    number_value = 0.0
            except ValueError:
                number_value = 0.0

            if chap['external_id'] in existing_chapters:
                c = existing_chapters[chap['external_id']]
                # Update fields
                c.title = chap['title']
                c.number = chap['number']
                c.number_value = number_value
                c.url = chap['url']
                c.published_at = published_at
                c.published_at_str = published_at_str
                to_update.append(c)
            else:
                to_create.append(Chapter(
                    manga=manga,
                    external_id=chap['external_id'],
                    title=chap['title'],
                    number=chap['number'],
                    number_value=number_value,
                    url=chap['url'],
                    published_at=published_at,
                    published_at_str=published_at_str
                ))
        
        if to_create:
            Chapter.objects.bulk_create(to_create)
        
        if to_update:
            Chapter.objects.bulk_update(to_update, fields=['title', 'number', 'number_value', 'url', 'published_at', 'published_at_str'])
    
    return manga

def get_chapter_images(source_name: str, chapter_url: str):
    scraper = get_scraper(source_name)
    if not scraper:
        logger.error(f"No scraper found for {source_name}")
        return []
    
    return scraper.get_chapter_images(chapter_url)
