from decimal import Decimal
from django.contrib.auth.models import User
from django.test import TestCase

from api.models import (
    Chapter,
    History,
    LibraryManga,
    Manga,
    MangaCrossSourceLink,
    MangaNote,
    Source,
)
from api.verdict_services import (
    delete_manga_note,
    export_user_data,
    get_all_verdict_buckets,
    get_manga_verdicts,
    get_profile_overview,
    import_user_data,
    update_profile_identity,
    upsert_manga_note,
    validate_half_point_score,
)


class VerdictAndProfileServiceTests(TestCase):
    def setUp(self):
        self.user_a = User.objects.create_user(username="berk", email="berk@example.com", password="pw")
        self.user_b = User.objects.create_user(username="friend", email="friend@example.com", password="pw")
        self.asura = Source.objects.create(name="AsuraScans", base_url="https://asurascans.com")
        self.flame = Source.objects.create(name="FlameComics", base_url="https://flamecomics.xyz")

        self.manga_asura = Manga.objects.create(
            title="Solo Leveling",
            source=self.asura,
            external_id="solo-asura",
            url="https://asurascans.com/comics/solo-asura",
        )
        self.manga_flame = Manga.objects.create(
            title="Solo Leveling",
            source=self.flame,
            external_id="solo-flame",
            url="https://flamecomics.xyz/series/1",
        )
        self.chapter_1 = Chapter.objects.create(
            manga=self.manga_asura,
            number="42",
            number_value=42.0,
            title="Chapter 42",
            external_id="ch-42",
            url="https://asurascans.com/comics/solo-asura/chapter/42",
        )
        History.objects.create(user=self.user_a, manga=self.manga_asura, chapter=self.chapter_1, page=5)
        LibraryManga.objects.create(user=self.user_a, manga=self.manga_asura, status=LibraryManga.READING)

    def test_half_point_score_validation(self):
        self.assertEqual(validate_half_point_score(6.5), Decimal("6.5"))
        self.assertEqual(validate_half_point_score(10), Decimal("10.0"))
        self.assertIsNone(validate_half_point_score(None))
        with self.assertRaises(ValueError):
            validate_half_point_score(6.3)
        with self.assertRaises(ValueError):
            validate_half_point_score(10.5)
        with self.assertRaises(ValueError):
            validate_half_point_score(0)

    def test_privacy_default_hides_progress_unless_opted_in(self):
        note_private = upsert_manga_note(
            user=self.user_a,
            manga=self.manga_asura,
            verdict=MangaNote.PEAK,
            score=9.5,
            body="Absolute peak.",
            share_progress=False,
        )
        self.assertFalse(note_private["share_progress"])
        self.assertEqual(note_private["progress_label"], "")

        note_shared = upsert_manga_note(
            user=self.user_a,
            manga=self.manga_asura,
            verdict=MangaNote.PEAK,
            score=9.5,
            body="Absolute peak.",
            share_progress=True,
        )
        self.assertTrue(note_shared["share_progress"])
        self.assertIn("Ch. 42", note_shared["progress_label"])
        self.assertIn("Reading", note_shared["progress_label"])
        # Only 1 editable verdict row per user
        self.assertEqual(MangaNote.objects.filter(user=self.user_a).count(), 1)

    def test_cross_source_verdict_visibility(self):
        MangaCrossSourceLink.objects.create(
            user=self.user_a,
            manga_1=self.manga_asura,
            manga_2=self.manga_flame,
            source_1="AsuraScans",
            source_2="FlameComics",
        )
        upsert_manga_note(
            user=self.user_a,
            manga=self.manga_asura,
            verdict=MangaNote.PEAK,
            score=9.0,
            body="Must read!",
        )
        # Friend viewing FlameComics sibling sees the verdict from AsuraScans!
        flame_notes = get_manga_verdicts(self.manga_flame, current_user=self.user_b)
        self.assertEqual(len(flame_notes), 1)
        self.assertEqual(flame_notes[0]["verdict"], MangaNote.PEAK)
        self.assertFalse(flame_notes[0]["is_mine"])

        buckets = get_all_verdict_buckets(current_user=self.user_b)
        self.assertEqual(len(buckets), 1)
        self.assertIn(self.manga_flame.id, buckets[0]["related_manga_ids"])

        # Deleting from sibling deletes the user's note cleanly
        self.assertTrue(delete_manga_note(self.user_a, self.manga_flame))
        self.assertEqual(MangaNote.objects.count(), 0)

    def test_profile_identity_overview_and_export_import(self):
        updated = update_profile_identity(
            self.user_a,
            display_name="ShadowMonarch",
            avatar_color="#a855f7",
            default_share_progress=False,
        )
        self.assertEqual(updated["display_name"], "ShadowMonarch")
        self.assertEqual(updated["avatar_color"], "#a855f7")

        upsert_manga_note(
            user=self.user_a,
            manga=self.manga_asura,
            verdict=MangaNote.PEAK,
            score=9.5,
            body="Unmatched.",
        )

        overview = get_profile_overview(self.user_a)
        self.assertEqual(overview["stats"]["total_library"], 1)
        self.assertEqual(overview["stats"]["total_chapters_read"], 1)
        self.assertEqual(overview["stats"]["total_verdicts"], 1)
        self.assertEqual(overview["stats"]["favorite_source"], "AsuraScans")

        MangaCrossSourceLink.objects.create(
            user=self.user_a,
            manga_1=self.manga_asura,
            manga_2=self.manga_flame,
            source_1="AsuraScans",
            source_2="FlameComics",
        )

        exported = export_user_data(self.user_a)
        self.assertEqual(exported["format"], "libcom-backup-v2")
        self.assertEqual(len(exported["library"]), 1)
        self.assertEqual(len(exported["verdicts"]), 1)
        self.assertEqual(len(exported["history"]), 1)
        self.assertEqual(exported["history"][0]["chapter_number"], "42")
        self.assertEqual(len(exported["cross_source_links"]), 1)

        # Full round-trip restore into user_b safely without touching user_a or Manga IDs
        original_id = self.manga_asura.id
        import_res = import_user_data(
            self.user_b,
            items=[
                {
                    "manga_id": original_id,
                    "status": LibraryManga.COMPLETED,
                    "verdict": MangaNote.GOOD,
                    "score": 8.5,
                    "body": "Imported review",
                }
            ],
            history_items=exported["history"],
            profile_data=exported["profile"],
            cross_source_links=exported["cross_source_links"],
        )
        self.assertEqual(import_res["imported_library"], 1)
        self.assertEqual(import_res["imported_verdicts"], 1)
        self.assertEqual(import_res["imported_history"], 1)
        self.assertEqual(import_res["imported_links"], 1)
        self.assertTrue(import_res["profile_restored"])
        self.assertTrue(Manga.objects.filter(id=original_id).exists())
        self.assertEqual(LibraryManga.objects.filter(user=self.user_b).count(), 1)
        self.assertEqual(History.objects.filter(user=self.user_b).count(), 1)
        self.assertEqual(MangaCrossSourceLink.objects.filter(user=self.user_b).count(), 1)
