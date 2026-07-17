from datetime import datetime, timezone
from unittest.mock import Mock, patch

from django.contrib.auth.models import User
from django.test import TestCase

from .manga_sync import refresh_existing_manga
from .models import Chapter, History, Manga, Source


class MangaSyncTests(TestCase):
    def test_legacy_refresh_preserves_manga_and_history_ids(self):
        source = Source.objects.create(name="asura", base_url="https://asurascans.com")
        user = User.objects.create_user(username="reader")
        manga = Manga.objects.create(
            source=source,
            external_id="old-id",
            title="Terminally-Ill Genius Dark Knight",
            url="https://asuracomic.net/series/terminally-ill-genius-dark-knight-old-id",
            cover_image="https://gg.asuracomic.net/old.webp",
        )
        old_chapter = Chapter.objects.create(
            manga=manga,
            external_id="old-chapter-id",
            title="Old chapter",
            number="1",
            number_value=1,
            url="https://asuracomic.net/old-chapter",
        )
        history = History.objects.create(
            user=user,
            manga=manga,
            chapter=old_chapter,
            page=7,
            total_pages=20,
        )
        details = {
            "title": manga.title,
            "description": "Current description",
            "cover_image": "https://cdn.asurascans.com/current.webp",
            "author": "Author",
            "status": "Ongoing",
            "url": "https://asurascans.com/comics/terminally-ill-genius-dark-knight-new-id",
            "chapters": [
                {
                    "external_id": "new-chapter-id",
                    "number": "1",
                    "title": "Chapter 1",
                    "url": "https://asurascans.com/current-chapter-1",
                    "published_at": datetime.now(timezone.utc),
                    "published_at_str": "Today",
                },
                {
                    "external_id": "new-chapter-2-id",
                    "number": "2",
                    "title": "Chapter 2",
                    "url": "https://asurascans.com/current-chapter-2",
                    "published_at": None,
                    "published_at_str": None,
                },
            ],
        }
        scraper = Mock()
        scraper.get_manga_details.side_effect = [None, details]

        with patch("api.manga_sync.get_scraper", return_value=scraper), patch(
            "api.manga_sync.find_current_source_result",
            return_value={"url": details["url"], "title": details["title"]},
        ):
            repaired = refresh_existing_manga(manga)

        self.assertEqual(repaired.id, manga.id)
        self.assertEqual(repaired.external_id, "new-id")
        self.assertEqual(repaired.url, details["url"])
        self.assertEqual(repaired.cover_image, details["cover_image"])
        self.assertEqual(Chapter.objects.filter(manga=manga).count(), 2)

        history.refresh_from_db()
        old_chapter.refresh_from_db()
        self.assertEqual(history.manga_id, manga.id)
        self.assertEqual(history.chapter_id, old_chapter.id)
        self.assertEqual(old_chapter.external_id, "new-chapter-id")
        self.assertEqual(old_chapter.url, "https://asurascans.com/current-chapter-1")
        self.assertEqual(history.page, 7)
