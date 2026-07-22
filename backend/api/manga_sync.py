"""Synchronize source details into existing Manga rows without losing progress."""

import logging
import re
from decimal import Decimal, InvalidOperation

from django.db import transaction

from .manga_identity import find_current_source_result, is_legacy_source_url, normalize_title
from .models import Chapter, Manga
from .scrapers import get_scraper
from .source_registry import normalize_source_name


logger = logging.getLogger(__name__)


def chapter_number_key(value):
    match = re.search(r"(\d+(?:\.\d+)?)", str(value or ""))
    if not match:
        return None
    try:
        return str(Decimal(match.group(1)).normalize())
    except (InvalidOperation, ValueError):
        return None


def _has_user_data(manga):
    return manga.history_entries.exists() or manga.library_entries.exists()


def _preferred_candidate(source, title):
    candidates = [
        manga
        for manga in Manga.objects.filter(source=source)
        if normalize_title(manga.title) == normalize_title(title)
    ]
    if not candidates:
        return None

    user_candidates = [manga for manga in candidates if _has_user_data(manga)]
    if user_candidates:
        candidates = user_candidates
    else:
        legacy_candidates = [
            manga for manga in candidates
            if is_legacy_source_url(source.name, manga.url)
        ]
        if legacy_candidates:
            candidates = legacy_candidates

    candidates.sort(
        key=lambda manga: (
            _has_user_data(manga),
            manga.chapters.count(),
            manga.updated_at,
            manga.id,
        ),
        reverse=True,
    )
    return candidates[0]


def _find_or_create_manga(source, details, requested_external_id=None, existing=None):
    if existing is not None:
        return existing, True

    title = details.get("title") or "Unknown"
    # Prefer the user's old row so its internal ID remains stable. Keep its
    # legacy external_id if a newer duplicate already occupies the new ID.
    preferred = _preferred_candidate(source, title)
    if preferred:
        return preferred, True

    external_id = requested_external_id or details.get("external_id") or details.get("url")
    manga = Manga.objects.filter(source=source, external_id=external_id).first()
    if manga:
        return manga, True

    return Manga(source=source, external_id=external_id), False


def sync_manga_record(source, details, requested_external_id=None, existing=None):
    """Upsert details and reconcile chapters while keeping existing row IDs."""
    if not details or not details.get("title"):
        return None

    with transaction.atomic():
        manga, _ = _find_or_create_manga(
            source,
            details,
            requested_external_id=requested_external_id,
            existing=existing,
        )
        current_external_id = details.get("external_id") or requested_external_id
        if current_external_id:
            duplicate_exists = Manga.objects.filter(
                source=source,
                external_id=current_external_id,
            ).exclude(id=manga.id).exists()
            if not duplicate_exists:
                manga.external_id = current_external_id
        if not manga.external_id:
            manga.external_id = current_external_id or details.get("url")

        manga.title = details.get("title") or manga.title
        manga.description = details.get("description") or ""
        manga.cover_image = details.get("cover_image") or manga.cover_image
        manga.url = details.get("url") or manga.url
        manga.author = details.get("author") or "Unknown"
        manga.status = details.get("status") or "Unknown"
        manga.save()

        existing_chapters = list(Chapter.objects.filter(manga=manga))
        by_external_id = {chapter.external_id: chapter for chapter in existing_chapters}
        by_number = {}
        for chapter in existing_chapters:
            key = chapter_number_key(chapter.number)
            if key is not None and key not in by_number:
                by_number[key] = chapter

        to_create = []
        to_update = []
        matched_ids = set()

        for chapter_data in details.get("chapters", []):
            external_id = str(chapter_data.get("external_id") or chapter_data.get("url"))
            number = str(chapter_data.get("number") or "0")
            chapter = by_external_id.get(external_id)
            if chapter is None:
                candidate = by_number.get(chapter_number_key(number))
                if candidate is not None and candidate.id not in matched_ids:
                    chapter = candidate

            number_match = re.search(r"(\d+(?:\.\d+)?)", number)
            number_value = float(number_match.group(1)) if number_match else 0.0
            published_at = chapter_data.get("published_at")
            published_at_str = chapter_data.get("published_at_str")

            if chapter is None:
                to_create.append(Chapter(
                    manga=manga,
                    external_id=external_id,
                    title=chapter_data.get("title") or f"Chapter {number}",
                    number=number,
                    number_value=number_value,
                    url=chapter_data.get("url") or "",
                    published_at=published_at,
                    published_at_str=published_at_str,
                ))
                continue

            matched_ids.add(chapter.id)
            chapter.external_id = external_id
            chapter.title = chapter_data.get("title") or f"Chapter {number}"
            chapter.number = number
            chapter.number_value = number_value
            chapter.url = chapter_data.get("url") or chapter.url
            chapter.published_at = published_at
            chapter.published_at_str = published_at_str
            to_update.append(chapter)

        if to_create:
            Chapter.objects.bulk_create(to_create)
        if to_update:
            Chapter.objects.bulk_update(
                to_update,
                fields=[
                    "external_id", "title", "number", "number_value", "url",
                    "published_at", "published_at_str",
                ],
            )

    return manga


def sync_manga_details(source_name, manga_url, external_id=None):
    """Fetch current source details and reconcile them into one local Manga row."""
    scraper = get_scraper(source_name)
    if not scraper:
        logger.warning("Manga sync skipped source=%s reason=unknown_source", source_name)
        return None

    logger.info("Fetching manga details source=%s", normalize_source_name(source_name))
    details = scraper.get_manga_details(manga_url)
    if not details:
        logger.warning(
            "Manga sync returned no details source=%s",
            normalize_source_name(source_name),
        )
        return None

    from .services import get_source_record

    source = get_source_record(source_name)
    if source is None:
        logger.warning(
            "Manga sync skipped source=%s reason=unregistered_source",
            normalize_source_name(source_name),
        )
        return None

    return sync_manga_record(
        source,
        details,
        requested_external_id=external_id or details.get("external_id") or manga_url,
    )


def upsert_discovery_manga(source, title, external_id, url, cover_image=None):
    """Store lightweight search/latest metadata without splitting legacy rows."""
    if not title or not external_id or not url:
        return None

    with transaction.atomic():
        manga, exists = _find_or_create_manga(
            source,
            {
                "title": title,
                "url": url,
                "external_id": external_id,
            },
            requested_external_id=external_id,
        )
        manga.title = title
        manga.url = url
        if cover_image:
            manga.cover_image = cover_image
        if not exists:
            manga.description = ""
            manga.author = "Unknown"
            manga.status = "Unknown"
        manga.save()
    return manga


def refresh_existing_manga(manga):
    """Refresh an existing row, recovering its current URL when needed."""
    scraper = get_scraper(manga.source.name)
    if not scraper:
        return None

    details = scraper.get_manga_details(manga.url)
    if details:
        return sync_manga_record(manga.source, details, existing=manga)

    result = find_current_source_result(scraper, manga.title)
    if not result:
        return None

    details = scraper.get_manga_details(result.get("url"))
    if not details:
        return None
    return sync_manga_record(manga.source, details, existing=manga)
