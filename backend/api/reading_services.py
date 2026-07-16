"""Shared reading, history, and followed-manga update calculations."""

from .models import Chapter, History, LibraryManga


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
