import unittest
from unittest.mock import Mock, patch

from bs4 import BeautifulSoup

from api.scrapers.asura import AsuraScraper
from api.scrapers import SCRAPERS, get_scraper
from api.scrapers.manhuaus import ManhuaUSScraper
from api.scrapers.thunderscans import ThunderScansScraper
from api.scrapers.vortexscans import VortexScansScraper
from api.source_registry import SOURCE_DEFINITIONS, normalize_source_name
from api.image_proxy import is_allowed_image_url


class ScraperContractTests(unittest.TestCase):
    def test_source_names_share_one_canonical_key(self):
        self.assertEqual(normalize_source_name("AsuraScans"), "asura")
        self.assertEqual(normalize_source_name("Thunder Scans"), "thunderscans")
        self.assertEqual(normalize_source_name("Vortex Scans"), "vortexscans")
        self.assertEqual(normalize_source_name("ManhuaUS"), "manhuaus")
        self.assertIsNotNone(get_scraper("Thunder Scans"))
        self.assertIsNotNone(get_scraper("Vortex Scans"))

    def test_active_scrapers_have_one_source_definition(self):
        self.assertEqual(set(SCRAPERS), set(SOURCE_DEFINITIONS))
        for source_key, definition in SOURCE_DEFINITIONS.items():
            self.assertTrue(definition["name"])
            self.assertTrue(definition["base_url"].startswith("https://"))

    def test_image_proxy_accepts_registered_hosts_and_rejects_private_urls(self):
        with patch("api.image_proxy._resolves_to_public_address", return_value=True):
            self.assertTrue(
                is_allowed_image_url("https://cdn.asurascans.com/cover.webp", "asura")
            )
        self.assertFalse(is_allowed_image_url("http://127.0.0.1/private", "asura"))
        self.assertFalse(is_allowed_image_url("https://example.invalid/cover.webp", "asura"))

    def test_asura_astro_search_details_and_reader_payloads(self):
        search_html = """
        <astro-island component-url="/src/components/BrowseFilters.tsx"
          props='{"initialSeries":[{"title":"Demo","cover":"https://cdn/demo.webp","public_url":"/comics/demo-abc"}]}'></astro-island>
        """
        details_html = """
        <script type="application/ld+json">
          {"@type":"ComicSeries","name":"Demo","description":"Description","image":"https://cdn/demo.webp"}
        </script>
        <h1>Demo</h1>
        <a href="/comics/demo-abc/chapter/2">Chapter 2</a>
        <astro-island component-url="/src/components/ChapterList.tsx"
          props='{"chapters":[{"id":22,"number":2,"slug":"chapter-2","published_at":"2026-07-16T00:00:00Z","is_locked":false}]}'></astro-island>
        """
        reader_html = """
        <astro-island component-url="/src/components/ChapterReader.tsx"
          props='{"pages":[{"url":"https://cdn/page-1.webp"},{"url":"https://cdn/page-2.webp"}]}'></astro-island>
        """
        scraper = AsuraScraper()

        with patch.object(scraper, "_get_soup", return_value=BeautifulSoup(search_html, "html.parser")):
            results = scraper.search("demo")
        self.assertEqual(results[0]["url"], "https://asurascans.com/comics/demo-abc")
        self.assertEqual(results[0]["cover_image"], "https://cdn/demo.webp")

        with patch.object(scraper, "_get_soup", return_value=BeautifulSoup(details_html, "html.parser")):
            details = scraper.get_manga_details("https://asurascans.com/series/demo-abc")
        self.assertEqual(details["chapters"][0]["url"], "https://asurascans.com/comics/demo-abc/chapter/2")
        self.assertEqual(details["chapters"][0]["external_id"], "22")

        with patch.object(scraper, "_get_soup", return_value=BeautifulSoup(reader_html, "html.parser")):
            images = scraper.get_chapter_images("https://asurascans.com/comics/demo-abc/chapter/2")
        self.assertEqual(images, ["https://cdn/page-1.webp", "https://cdn/page-2.webp"])

    def test_manhaus_embedded_chapters_and_latest_cards(self):
        detail_html = """
        <h1>Demo Manhua</h1>
        <img class="wp-post-image" src="https://manhuaus.club/cover.webp">
        <script id="mk-chapters-data" type="application/json">
          {"items":[{"id":7,"num":"12","name":"Chapter 12","url":"https://manhuaus.club/manga/demo/chapter-12/","lk":0}]}
        </script>
        """
        latest_html = """
        <div id="latestWrap"><div class="gcard-w">
          <a class="gcard" href="https://manhuaus.club/manga/demo/" title="Demo Manhua">
            <img src="https://manhuaus.club/cover.webp">
          </a>
          <span class="g-t">Demo Manhua</span>
          <a class="gc-ch"><span class="gc-cl">Chapter 12</span><span class="gc-ago">Today</span></a>
        </div></div>
        """
        scraper = ManhuaUSScraper()

        with patch.object(scraper, "_get_soup", return_value=BeautifulSoup(detail_html, "html.parser")):
            details = scraper.get_manga_details("https://manhuaus.com/manga/demo/")
        self.assertEqual(details["chapters"][0]["external_id"], "7")
        self.assertEqual(details["chapters"][0]["url"], "https://manhuaus.club/manga/demo/chapter-12/")
        self.assertEqual(details["url"], "https://manhuaus.club/manga/demo/")

        with patch.object(scraper, "_get_soup", return_value=BeautifulSoup(latest_html, "html.parser")):
            latest = scraper.get_latest_updates(1)
        self.assertEqual(latest[0]["latest_chapter"], "Chapter 12")
        self.assertEqual(latest[0]["external_id"], "demo")

    def test_thunder_skips_locked_chapters_and_keeps_clean_title(self):
        html = """
        <h1>Demo</h1>
        <div id="chapterlist"><ul>
          <li><a data-bs-target="#lockedChapterModal" data-title="Chapter 20">Chapter 20</a></li>
          <li><a href="/demo-chapter-19/"><span class="chapternum">Chapter 19</span><span class="chapterdate">Today</span></a></li>
        </ul></div>
        """
        scraper = ThunderScansScraper()
        with patch.object(scraper, "_get_soup", return_value=BeautifulSoup(html, "html.parser")):
            details = scraper.get_manga_details("https://en-thunderscans.com/comics/demo/")
        self.assertEqual(len(details["chapters"]), 1)
        self.assertEqual(details["chapters"][0]["title"], "Chapter 19")
        self.assertEqual(details["chapters"][0]["published_at_str"], "Today")

    def test_merge_latest_sorts_chronologically_across_sources(self):
        from api.discovery import _merge_latest

        mixed = [
            {
                "title": "Old Flame Series",
                "url": "https://flamecomics.xyz/series/1",
                "source": "flamecomics",
                "latest_chapter": "Chapter 90",
                "published_at": "2026-12-08T12:00:00+00:00",
            },
            {
                "title": "Recent Asura Series",
                "url": "https://asurascans.com/comics/recent",
                "source": "asura",
                "latest_chapter": "Chapter 156",
                "published_at": "2 days ago",
            },
            {
                "title": "Fresh Vortex Series",
                "url": "https://vortexscans.org/series/fresh#1",
                "source": "vortexscans",
                "latest_chapter": "Ch. 12",
                "published_at": "15m ago",
            },
            {
                "title": "Week Old Thunder Series",
                "url": "https://en-thunderscans.com/comics/week/",
                "source": "thunderscans",
                "latest_chapter": "Ch. 44",
                "published_at": "6 days ago",
            },
        ]
        ordered = _merge_latest(mixed)
        self.assertEqual(
            [item["title"] for item in ordered],
            [
                "Fresh Vortex Series",
                "Recent Asura Series",
                "Week Old Thunder Series",
                "Old Flame Series",
            ],
        )

    def test_vortex_uses_manga_post_from_chapter_response(self):
        search_response = Mock()
        search_response.raise_for_status.return_value = None
        search_response.json.return_value = {"posts": []}
        chapters_response = Mock()
        chapters_response.raise_for_status.return_value = None
        chapters_response.json.return_value = {
            "post": {
                "chapters": [{
                    "id": 9,
                    "number": 1,
                    "mangaPost": {
                        "postTitle": "Demo Vortex",
                        "featuredImage": "https://vortex/cover.webp",
                    },
                }]
            }
        }
        scraper = VortexScansScraper()
        scraper.session.get = Mock(side_effect=[search_response, chapters_response])

        details = scraper.get_manga_details("https://vortexscans.org/series/demo-hash#42")
        self.assertEqual(details["title"], "Demo Vortex")
        self.assertEqual(details["cover_image"], "https://vortex/cover.webp")


if __name__ == "__main__":
    unittest.main()
