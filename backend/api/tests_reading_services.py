from django.contrib.auth.models import User
from django.test import TestCase

from .models import Chapter, History, LibraryManga, Manga, Source
from .reading_services import get_history, get_library


class ReadingServiceTests(TestCase):
    def setUp(self):
        self.source = Source.objects.create(
            name="AsuraScans",
            base_url="https://asurascans.com",
        )
        self.user = User.objects.create_user(username="reader")
        self.manga = Manga.objects.create(
            source=self.source,
            external_id="demo",
            title="Demo Manga",
            url="https://asurascans.com/comics/demo",
        )
        self.chapter_one = Chapter.objects.create(
            manga=self.manga,
            external_id="chapter-1",
            number="1",
            number_value=1,
            url="https://asurascans.com/comics/demo/chapter/1",
        )
        self.chapter_two = Chapter.objects.create(
            manga=self.manga,
            external_id="chapter-2",
            number="2",
            number_value=2,
            url="https://asurascans.com/comics/demo/chapter/2",
        )

    def test_history_returns_latest_entry_per_manga(self):
        older = History.objects.create(
            user=self.user,
            manga=self.manga,
            chapter=self.chapter_one,
        )
        History.objects.create(
            user=self.user,
            manga=self.manga,
            chapter=self.chapter_two,
        )

        self.assertEqual(get_history(self.user).count(), 1)
        self.assertEqual(get_history(self.user).first().chapter_id, self.chapter_two.id)
        self.assertNotEqual(older.id, get_history(self.user).first().id)

    def test_library_uses_shared_unread_rules(self):
        History.objects.create(
            user=self.user,
            manga=self.manga,
            chapter=self.chapter_one,
        )
        LibraryManga.objects.create(
            user=self.user,
            manga=self.manga,
            status=LibraryManga.READING,
        )

        library = get_library(self.user)

        self.assertEqual(len(library), 1)
        self.assertEqual(library[0]["total_chapters"], 2)
        self.assertEqual(library[0]["unread_chapters"], 1)
