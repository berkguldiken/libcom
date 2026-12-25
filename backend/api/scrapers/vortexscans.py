import logging
import re

from bs4 import BeautifulSoup
import requests

from .base import BaseScraper

logger = logging.getLogger(__name__)


class VortexScansScraper(BaseScraper):
    """
    Vortex Scans scraper - Iken API for catalog/chapters + SSR chapter page for reader images.
    """

    def __init__(self):
        super().__init__("https://vortexscans.org")
        self.api_url = "https://api.vortexscans.org"
        self.session = requests.Session()
        self.headers = {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/131.0.0.0 Safari/537.36"
            ),
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "en-US,en;q=0.9",
            "Referer": f"{self.base_url}/",
        }
        self.session.headers.update(self.headers)
        self.per_page = 18

    def search(self, query):
        """Search for manga using API."""
        try:
            url = f"{self.api_url}/api/query"
            params = {
                "searchTerm": query.strip(),
                "page": 1,
                "perPage": self.per_page,
            }

            response = self.session.get(url, params=params, timeout=15)
            response.raise_for_status()
            data = response.json()

            results = []
            for post in data.get("posts", []):
                if post.get("isNovel", False):
                    continue

                results.append(
                    {
                        "title": post.get("postTitle", "Unknown"),
                        "url": f"{self.base_url}/series/{post.get('slug', '')}#{post.get('id', '')}",
                        "cover_image": post.get("featuredImage"),
                        "external_id": str(post.get("id", "")),
                    }
                )

            return results
        except Exception as e:
            logger.error(f"Error searching Vortex Scans: {e}")
            return []

    def get_manga_details(self, manga_url):
        """Get manga details and accessible chapters from API."""
        try:
            slug = manga_url.split("/series/")[-1].split("#")[0].strip("/")
            post_id = manga_url.split("#")[-1] if "#" in manga_url else None

            if not post_id:
                search_results = self.search(slug.replace("-", " "))
                if not search_results:
                    return None
                post_id = search_results[0]["external_id"]

            # Query series metadata first
            search_url = f"{self.api_url}/api/query"
            search_params = {
                "searchTerm": slug.replace("-", " "),
                "page": 1,
                "perPage": 5,
            }
            search_response = self.session.get(
                search_url, params=search_params, timeout=15
            )
            search_response.raise_for_status()
            search_data = search_response.json()

            manga_info = None
            for post in search_data.get("posts", []):
                if str(post.get("id")) == str(post_id) or post.get("slug") == slug:
                    manga_info = post
                    break

            if not manga_info:
                manga_info = (
                    search_data.get("posts", [{}])[0]
                    if search_data.get("posts")
                    else {}
                )

            # Get chapters from API
            chapters_url = f"{self.api_url}/api/chapters"
            params = {
                "postId": post_id,
                "skip": 0,
                "take": 900,
                "order": "desc",
            }

            response = self.session.get(chapters_url, params=params, timeout=15)
            response.raise_for_status()
            data = response.json()

            post_data = data.get("post", {})

            if not manga_info:
                first_chapter = (post_data.get("chapters") or [{}])[0]
                manga_info = first_chapter.get("mangaPost") or {}

            series_slug = manga_info.get("slug") or slug

            chapters = []
            for ch in post_data.get("chapters", []):
                if (
                    ch.get("isLocked", False)
                    or ch.get("isPermanentlyLocked", False)
                    or ch.get("isShortLinkLocked", False)
                    or not ch.get("isAccessible", True)
                ):
                    continue

                chapter_num = self.format_chapter_number(str(ch.get("number", 0)))
                chapter_title = ch.get("title") or f"Chapter {chapter_num}"
                chapter_slug = ch.get("slug") or f"chapter-{chapter_num}"

                chapters.append(
                    {
                        "number": chapter_num,
                        "title": chapter_title,
                        "url": f"{self.base_url}/series/{series_slug}/{chapter_slug}",
                        "external_id": str(ch.get("id", "")),
                        "published_at": ch.get("createdAt"),
                    }
                )

            return {
                "title": manga_info.get("postTitle", "Unknown"),
                "description": manga_info.get("postContent", ""),
                "cover_image": manga_info.get("featuredImage"),
                "author": manga_info.get("author", "Unknown"),
                "status": self._map_status(manga_info.get("seriesStatus", "")),
                "chapters": chapters,
            }
        except Exception as e:
            logger.error(f"Error getting Vortex Scans details: {e}")
            return None

    def _map_status(self, status):
        """Map API status to standard status."""
        status_map = {
            "ongoing": "Ongoing",
            "completed": "Completed",
            "hiatus": "Hiatus",
            "cancelled": "Cancelled",
        }
        return status_map.get(status.lower(), "Unknown") if status else "Unknown"

    def _resolve_legacy_chapter_url(self, chapter_url):
        """
        Older DB chapters stored /series/{slug}/{numeric_id} while Vortex's web
        reader expects /series/{slug}/{chapter_slug}. Resolve numeric IDs safely.
        """
        match = re.search(r"/series/([^/?#]+)/(\d+)/?$", chapter_url)
        if not match:
            return chapter_url

        series_slug, chapter_id = match.group(1), match.group(2)
        try:
            search_res = self.session.get(
                f"{self.api_url}/api/query",
                params={"searchTerm": series_slug.replace("-", " "), "page": 1, "perPage": 5},
                timeout=15,
            )
            if not search_res.ok:
                return chapter_url
            posts = search_res.json().get("posts", [])
            post = next((p for p in posts if p.get("slug") == series_slug), posts[0] if posts else None)
            if not post or not post.get("id"):
                return chapter_url

            ch_res = self.session.get(
                f"{self.api_url}/api/chapters",
                params={"postId": post["id"], "skip": 0, "take": 900, "order": "desc"},
                timeout=15,
            )
            if not ch_res.ok:
                return chapter_url
            for ch in ch_res.json().get("post", {}).get("chapters", []):
                if str(ch.get("id")) == chapter_id and ch.get("slug"):
                    return f"{self.base_url}/series/{series_slug}/{ch['slug']}"
        except Exception as e:
            logger.warning(f"Could not resolve legacy Vortex chapter URL {chapter_url}: {e}")
        return chapter_url

    @staticmethod
    def _extract_images_from_chapter_html(html):
        """Extract ordered reader page images from Vortex's SSR chapter page."""
        soup = BeautifulSoup(html, "html.parser")
        images = []
        seen = set()

        for img in soup.find_all("img"):
            src = (img.get("src") or img.get("data-src") or "").strip()
            if not src.startswith("https://"):
                continue
            lower = src.lower()
            if any(
                skip in lower
                for skip in (
                    "/featured/",
                    "/emotes/",
                    "/avatar",
                    "/logo",
                    "/icon",
                    "favicon",
                )
            ):
                continue

            alt = (img.get("alt") or "").lower()
            classes = " ".join(img.get("class") or []).lower()
            is_reader_page = (
                "page " in alt
                or "object-contain" in classes
                or "/upload/series/" in lower
            )
            if not is_reader_page:
                continue

            if src not in seen:
                seen.add(src)
                images.append(src)

        return images

    def get_chapter_images(self, chapter_url):
        """
        Get chapter images from Vortex's SSR chapter page (since /api/chapter
        now requires website session auth and returns 401).
        """
        try:
            target_url = self._resolve_legacy_chapter_url(chapter_url)
            html_headers = {
                **self.headers,
                "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            }
            response = self.session.get(target_url, headers=html_headers, timeout=15)
            if response.ok:
                images = self._extract_images_from_chapter_html(response.text)
                if images:
                    return images

            # Secondary fallback to legacy /api/chapter endpoint if unlocked
            last_seg = chapter_url.rstrip("/").split("/")[-1]
            if last_seg.isdigit():
                api_res = self.session.get(
                    f"{self.api_url}/api/chapter",
                    params={"chapterId": last_seg},
                    timeout=15,
                )
                if api_res.ok:
                    chapter_data = api_res.json().get("chapter", {})
                    images_data = sorted(
                        chapter_data.get("images", []),
                        key=lambda x: x.get("order", 0),
                    )
                    return [img.get("url", "") for img in images_data if img.get("url")]

            return []
        except Exception as e:
            logger.error(f"Error getting Vortex Scans chapter images: {e}")
            return []

    def get_latest_updates(self, page=1):
        """Get latest updated series (ordered by lastChapterAddedAt desc)."""
        try:
            url = f"{self.api_url}/api/posts"
            params = {
                "page": page,
                "perPage": self.per_page,
                "isNovel": "false",
            }

            response = self.session.get(url, params=params, timeout=15)
            response.raise_for_status()
            data = response.json()

            results = []
            for post in data.get("posts", []):
                if post.get("isNovel", False):
                    continue

                chapters = post.get("chapters") or []
                ch_num = (
                    post.get("latestChapter")
                    or post.get("lastChapterNumber")
                    or post.get("lastChapter")
                )
                if ch_num is None and chapters:
                    first_ch = chapters[0]
                    ch_num = first_ch.get("number") or first_ch.get("chapterNumber")

                # Skip empty placeholder series with no published chapters
                if ch_num is None and not chapters:
                    continue

                latest_chapter = (
                    f"Ch. {self.format_chapter_number(str(ch_num))}"
                    if ch_num is not None
                    else "Latest"
                )
                published_at = (
                    post.get("lastChapterAddedAt")
                    or post.get("updatedAt")
                    or post.get("createdAt")
                    or "Recently"
                )

                results.append(
                    {
                        "title": post.get("postTitle", "Unknown"),
                        "url": f"{self.base_url}/series/{post.get('slug', '')}#{post.get('id', '')}",
                        "cover_image": post.get("featuredImage"),
                        "latest_chapter": latest_chapter,
                        "published_at": published_at,
                        "external_id": str(post.get("id", "")),
                        "source": "vortexscans",
                    }
                )

            return results
        except Exception as e:
            logger.error(f"Error getting Vortex Scans latest updates: {e}")
            return []
