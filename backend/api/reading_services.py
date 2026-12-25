"""Shared reading, history, and followed-manga update calculations."""

import concurrent.futures
import logging

from django.db.models import OuterRef, Subquery

from .manga_sync import refresh_existing_manga
from .models import Chapter, History, LibraryManga


logger = logging.getLogger(__name__)


def get_last_read(user, manga):
    return History.objects.filter(
        user=user,
        manga=manga,
    ).select_related('chapter').order_by('-last_read_at', '-id').first()


def get_unread_chapters(user, manga):
    """Return chapters after the user's progress, or all chapters if unread."""
    last_read = get_last_read(user, manga)
    chapters = Chapter.objects.filter(manga=manga)
    if last_read:
        chapters = chapters.filter(number_value__gt=last_read.chapter.number_value)
    return last_read, chapters.order_by('-number_value', '-id')


def get_history(user, limit=10, offset=0):
    """Return the latest history entry for each manga in reading order."""
    latest_for_manga = History.objects.filter(
        user=user,
        manga_id=OuterRef('manga_id'),
    ).order_by('-last_read_at', '-id')
    latest_chapter_number = Chapter.objects.filter(
        manga_id=OuterRef('manga_id'),
    ).order_by('-number_value', '-id').values('number')[:1]
    return History.objects.filter(
        user=user,
        id=Subquery(latest_for_manga.values('id')[:1]),
    ).select_related('manga', 'manga__source', 'chapter').annotate(
        latest_chapter_number=Subquery(latest_chapter_number),
    ).order_by('-last_read_at', '-id')[offset:offset + limit]


def get_manga_history(user, manga_id):
    """Return all history entries for one manga."""
    return History.objects.filter(
        user=user,
        manga_id=manga_id,
    ).select_related('manga', 'manga__source', 'chapter') \
        .order_by('-last_read_at', '-id')


def get_library(user):
    """Build library rows with the shared unread and chapter-count rules."""
    entries = LibraryManga.objects.filter(user=user) \
        .select_related('manga', 'manga__source').order_by('-created_at')

    result = []
    for entry in entries:
        _, unread_chapters = get_unread_chapters(user, entry.manga)
        total_chapters = entry.manga.chapters.count()
        unread_count = unread_chapters.count() if total_chapters else None
        result.append({
            'id': entry.id,
            'manga': entry.manga,
            'status': entry.status,
            'created_at': entry.created_at,
            'unread_chapters': unread_count,
            'total_chapters': total_chapters if total_chapters > 0 else None,
        })
    return result


def refresh_library(user, timeout=15):
    """Refresh followed manga through the ID-preserving sync path."""
    entries = list(
        LibraryManga.objects.filter(
            user=user,
            status=LibraryManga.READING,
        ).select_related('manga', 'manga__source')
    )
    if not entries:
        return

    def refresh_entry(entry):
        try:
            refresh_existing_manga(entry.manga)
        except Exception as exc:
            logger.warning(
                "Library refresh failed manga_id=%s error=%s",
                entry.manga.id,
                type(exc).__name__,
            )

    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:
        futures = [executor.submit(refresh_entry, entry) for entry in entries]
        concurrent.futures.wait(
            futures,
            timeout=timeout,
            return_when=concurrent.futures.ALL_COMPLETED,
        )


def get_library_updates(user):
    updates = []
    entries = LibraryManga.objects.filter(
        user=user,
        status=LibraryManga.READING,
    ).select_related('manga', 'manga__source')

    for entry in entries:
        _, unread_queryset = get_unread_chapters(user, entry.manga)
        unread_count = unread_queryset.count()
        if unread_count == 0:
            continue

        unread_chapters = list(unread_queryset[:5])
        updates.append({
            'manga': {
                'id': entry.manga.id,
                'title': entry.manga.title,
                'cover_image': entry.manga.cover_image,
                'url': entry.manga.url,
                'source': {
                    'id': entry.manga.source.id,
                    'name': entry.manga.source.name,
                    'base_url': entry.manga.source.base_url,
                    'is_active': entry.manga.source.is_active,
                },
            },
            'unread_chapters': [
                {
                    'id': chapter.id,
                    'number': chapter.number,
                    'title': chapter.title,
                    'url': chapter.url,
                    'published_at': chapter.published_at.isoformat() if chapter.published_at else None,
                }
                for chapter in unread_chapters
            ],
            'unread_count': unread_count,
        })

    updates.sort(
        key=lambda item: item['unread_chapters'][0]['id'] if item['unread_chapters'] else 0,
        reverse=True,
    )
    return updates
