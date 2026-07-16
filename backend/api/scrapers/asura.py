import json
import logging
import re
from datetime import datetime
from urllib.parse import urlencode, urljoin, urlsplit, urlunsplit

import requests
from bs4 import BeautifulSoup

from .base import BaseScraper


logger = logging.getLogger(__name__)


class AsuraScraper(BaseScraper):
    """Scraper for the current Astro-based Asura Scans site."""

    def __init__(self):
        super().__init__("https://asurascans.com")
        self.session = requests.Session()
        self.headers = {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/130.0.0.0 Safari/537.36"
            ),
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Referer": f"{self.base_url}/",
        }
        self.session.headers.update(self.headers)
        self.last_response_url = None

    def _get_soup(self, url):
        try:
            response = self.session.get(url, timeout=15, allow_redirects=True)
            response.raise_for_status()
            self.last_response_url = response.url
            return BeautifulSoup(response.text, "html.parser")
        except requests.RequestException as exc:
            logger.error("Error fetching %s: %s", url, exc)
            return None

    def _canonicalize_url(self, url):
        if not url:
            return url
        parts = urlsplit(urljoin(self.base_url, url))
        path = parts.path.replace("/series/", "/comics/")
        return urlunsplit(("https", "asurascans.com", path, parts.query, parts.fragment))

    def _decode_astro_value(self, value):
        """Decode the [type, value] format used in Astro island props."""
        if isinstance(value, list) and len(value) == 2 and isinstance(value[0], int):
            type_id, data = value
            if type_id == 0:
                return self._decode_astro_value(data) if isinstance(data, dict) else data
            if type_id == 1 and isinstance(data, list):
                return [self._decode_astro_value(item) for item in data]
            return data
        if isinstance(value, dict):
            return {key: self._decode_astro_value(item) for key, item in value.items()}
        return value

    def _island_props(self, soup, component_name=None):
        for island in soup.find_all("astro-island"):
            component_url = island.get("component-url", "")
            if component_name and component_name not in component_url:
                continue
            raw = island.get("props", "")
            if not raw:
                continue
            try:
                yield component_url, self._decode_astro_value(json.loads(raw))
            except (TypeError, json.JSONDecodeError) as exc:
                logger.warning("Could not decode Astro props from %s: %s", component_url, exc)

    @staticmethod
    def _image_from_element(element):
        if not element:
            return None
        for attr in ("src", "data-src", "data-lazy-src", "data-original"):
            value = element.get(attr)
            if value:
                return value.strip()
        srcset = element.get("srcset", "")
        if srcset:
            return srcset.split(",")[0].strip().split(" ")[0]
        return None

    def _series_results_from_props(self, soup):
        results = []
        for _, props in self._island_props(soup, "BrowseFilters"):
            for series in props.get("initialSeries", []):
                if not isinstance(series, dict):
                    continue
                public_url = series.get("public_url") or series.get("publicUrl")
                slug = series.get("slug")
                if not public_url and slug:
                    public_url = f"/comics/{slug}"
                if not public_url or not series.get("title"):
                    continue
                results.append({
                    "title": series["title"].strip(),
                    "url": self._canonicalize_url(public_url),
                    "cover_image": series.get("cover"),
                    "external_id": self._canonicalize_url(public_url).rstrip("/").split("/")[-1],
                })
            if results:
                return results
        return results

    def _series_results_from_dom(self, soup):
        grouped = {}
        for element in soup.select("a[href*='/comics/']"):
            href = element.get("href", "")
            if not href or "/chapter/" in href:
                continue
            url = self._canonicalize_url(href)
            item = grouped.setdefault(url, {"title": None, "cover_image": None})
            image = self._image_from_element(element.select_one("img"))
            item["cover_image"] = item["cover_image"] or image
            title_element = element.select_one("h1, h2, h3, h4, p")
            title = title_element.get_text(" ", strip=True) if title_element else element.get("title")
            if title:
                item["title"] = item["title"] or title
            parent = element.parent
            for _ in range(2):
                if not parent:
                    break
                item["cover_image"] = item["cover_image"] or self._image_from_element(parent.select_one("img"))
                title_element = parent.select_one("h1, h2, h3, h4, p")
                title = title_element.get_text(" ", strip=True) if title_element else None
                if title and len(title) > 1:
                    item["title"] = item["title"] or title
                parent = parent.parent

        return [
            {
                "title": item["title"],
                "url": url,
                "cover_image": item["cover_image"],
                "external_id": url.rstrip("/").split("/")[-1],
            }
            for url, item in grouped.items()
            if item["title"]
        ]

    def search(self, query):
        params = urlencode({"q": query})
        for path in (f"/browse?{params}", f"/series?{urlencode({'name': query})}"):
            soup = self._get_soup(f"{self.base_url}{path}")
            if not soup:
                continue
            results = self._series_results_from_props(soup) or self._series_results_from_dom(soup)
            unique = {}
            for result in results:
                unique[result["url"]] = result
            if unique:
                return list(unique.values())
        return []

    @staticmethod
    def _parse_datetime(value):
        if not value or not isinstance(value, str):
            return None
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return None

    @staticmethod
    def _json_ld_data(soup):
        for script in soup.find_all("script", type="application/ld+json"):
            try:
                data = json.loads(script.string or script.get_text())
            except (TypeError, json.JSONDecodeError):
                continue
            if isinstance(data, list):
                yield from data
            else:
                yield data

    def get_manga_details(self, manga_url):
        manga_url = self._canonicalize_url(manga_url)
        soup = self._get_soup(manga_url)
        if not soup:
            return None

        final_url = self._canonicalize_url(self.last_response_url or manga_url)
        manga_path = urlsplit(final_url).path.rstrip("/")
        title = description = cover_image = None
        author = "Unknown"
        status = "Unknown"

        for data in self._json_ld_data(soup):
            if data.get("@type") not in ("ComicSeries", "Article"):
                continue
            title = title or data.get("name") or data.get("headline")
            description = description or data.get("description")
            image = data.get("image")
            if isinstance(image, dict):
                image = image.get("url")
            cover_image = cover_image or image
            json_author = data.get("author")
            if isinstance(json_author, dict):
                author = json_author.get("name") or author

        title = title or (soup.select_one("h1") and soup.select_one("h1").get_text(" ", strip=True))
        description = description or (soup.select_one("meta[name='description']") or {}).get("content", "")
        cover_image = cover_image or self._image_from_element(
            soup.select_one("img[alt='poster'], img[alt*='cover'], meta[property='og:image']")
        )
        if not cover_image:
            meta_image = soup.select_one("meta[property='og:image']")
            cover_image = meta_image.get("content") if meta_image else None

        status_element = soup.select_one("span.capitalize")
        if status_element:
            status_text = status_element.get_text(" ", strip=True).lower()
            status = {
                "ongoing": "Ongoing",
                "completed": "Completed",
                "hiatus": "Hiatus",
                "dropped": "Cancelled",
                "season end": "Ongoing",
            }.get(status_text, status_text.capitalize())

        link_by_number = {}
        link_by_slug = {}
        for link in soup.select("a[href*='/chapter/']"):
            href = link.get("href")
            if not href:
                continue
            absolute = self._canonicalize_url(href)
            match = re.search(r"/chapter/([^/?#]+)", absolute)
            if match:
                link_by_slug[match.group(1)] = absolute
                link_by_number[match.group(1)] = absolute
                number_match = re.fullmatch(r"(?:chapter-)?(\d+(?:\.\d+)?)", match.group(1))
                if number_match:
                    link_by_number[number_match.group(1)] = absolute

        chapters = []
        seen_ids = set()
        for _, props in self._island_props(soup, "ChapterList"):
            for chapter in props.get("chapters", []):
                if not isinstance(chapter, dict) or chapter.get("is_locked"):
                    continue
                number = self.format_chapter_number(str(chapter.get("number", "0")))
                slug = str(chapter.get("slug") or f"chapter-{number}")
                external_id = str(chapter.get("id") or slug)
                if external_id in seen_ids:
                    continue
                seen_ids.add(external_id)
                chapter_url = (
                    chapter.get("url")
                    or link_by_slug.get(slug)
                    or link_by_number.get(number)
                    or f"{self.base_url}{manga_path}/chapter/{number}"
                )
                chapter_title = f"Chapter {number}"
                if chapter.get("title"):
                    chapter_title += f" - {chapter['title']}"
                chapters.append({
                    "number": number,
                    "title": chapter_title,
                    "url": self._canonicalize_url(chapter_url),
                    "external_id": external_id,
                    "published_at": self._parse_datetime(chapter.get("published_at")),
                    "published_at_str": chapter.get("time_ago"),
                })

        if not chapters:
            for link in soup.select("a[href*='/chapter/']"):
                href = link.get("href")
                match = re.search(r"/chapter/(\d+(?:\.\d+)?)", href or "")
                if not match:
                    continue
                number = self.format_chapter_number(match.group(1))
                url = self._canonicalize_url(href)
                external_id = url.rstrip("/").split("/")[-1]
                if external_id in seen_ids:
                    continue
                seen_ids.add(external_id)
                chapters.append({
                    "number": number,
                    "title": link.get_text(" ", strip=True) or f"Chapter {number}",
                    "url": url,
                    "external_id": external_id,
                    "published_at": None,
                    "published_at_str": None,
                })

        if not title:
            logger.error("Title not found for %s", manga_url)
            return None
        return {
            "title": title,
            "description": description or "",
            "cover_image": cover_image,
            "author": author,
            "status": status,
            "url": final_url,
            "external_id": final_url.rstrip("/").split("/")[-1],
            "chapters": chapters,
        }

    def get_chapter_images(self, chapter_url):
        chapter_url = self._canonicalize_url(chapter_url)
        soup = self._get_soup(chapter_url)
        if not soup:
            return []

        images = []
        for _, props in self._island_props(soup, "ChapterReader"):
            for page in props.get("pages", []):
                if isinstance(page, dict) and page.get("url"):
                    images.append(page["url"])
        if not images:
            for _, props in self._island_props(soup):
                for page in props.get("pages", []) if isinstance(props, dict) else []:
                    if isinstance(page, dict) and page.get("url"):
                        images.append(page["url"])
        if not images:
            for image in soup.find_all("img"):
                value = self._image_from_element(image)
                if value and ("cdn.asurascans.com" in value or "/chapters/" in value):
                    images.append(value)

        unique = []
        for image in images:
            if image not in unique:
                unique.append(image)
        return unique

    def get_latest_updates(self, page=1):
        url = f"{self.base_url}/browse?{urlencode({'order': 'update', 'page': page})}"
        soup = self._get_soup(url) or self._get_soup(self.base_url)
        if not soup:
            return []

        results = []
        for _, props in self._island_props(soup, "BrowseFilters"):
            for series in props.get("initialSeries", []):
                if not isinstance(series, dict) or not series.get("title"):
                    continue
                public_url = series.get("public_url") or series.get("publicUrl")
                if not public_url:
                    continue
                latest = (series.get("latest_chapters") or [{}])[0]
                number = latest.get("number") if isinstance(latest, dict) else None
                results.append({
                    "title": series["title"].strip(),
                    "url": self._canonicalize_url(public_url),
                    "cover_image": series.get("cover"),
                    "latest_chapter": f"Chapter {self.format_chapter_number(str(number))}" if number is not None else "Updated",
                    "published_at": (latest.get("published_at") if isinstance(latest, dict) else None) or series.get("last_chapter_at") or "Recently",
                    "source": "asura",
                    "external_id": self._canonicalize_url(public_url).rstrip("/").split("/")[-1],
                })
            if results:
                break

        if results:
            unique = {}
            for result in results:
                unique[result["url"]] = result
            return list(unique.values())

        fallback = self._series_results_from_dom(soup)
        return [
            {
                **result,
                "latest_chapter": "Updated",
                "published_at": "Recently",
                "source": "asura",
            }
            for result in fallback
        ]
