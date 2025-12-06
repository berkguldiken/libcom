import requests
from bs4 import BeautifulSoup
from urllib.parse import urljoin
from .base import BaseScraper
import logging

logger = logging.getLogger(__name__)

class FlameScraper(BaseScraper):
    def __init__(self):
        super().__init__("https://flamecomics.xyz/")
        self.search_url = "https://flamecomics.xyz/browse?q={query}"
        self.headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
        }

    def _get_soup(self, url):
        try:
            response = requests.get(url, headers=self.headers)
            response.raise_for_status()
            return BeautifulSoup(response.text, "html.parser")
        except requests.RequestException as e:
            logger.error(f"Error fetching {url}: {e}")
            return None

    def search(self, query):
        url = self.search_url.format(query=query)
        soup = self._get_soup(url)
        if not soup:
            return []

        results = []
        items = soup.select("div[class*='DescSeriesCard_cardContainer']")
        
        for item in items:
            try:
                title_el = item.select_one("a[class*='DescSeriesCard_title']")
                link_el = item.select_one("a[class*='DescSeriesCard_imageLink']")
                img_el = item.select_one("img")

                if title_el and link_el:
                    title = title_el.text.strip()
                    url = urljoin(self.base_url, link_el["href"])
                    img = img_el["src"] if img_el else None
                    
                    # Extract external ID from URL
                    external_id = link_el["href"].split("/")[-1]

                    results.append({
                        'title': title,
                        'url': url,
                        'cover_image': img,
                        'external_id': external_id
                    })
            except Exception as e:
                logger.warning(f"Error parsing Flame search result: {e}")
                continue
        return results

    def get_manga_details(self, manga_url):
        soup = self._get_soup(manga_url)
        if not soup:
            return None

        try:
            # Basic details
            title_el = soup.select_one("h1")
            title = title_el.text.strip() if title_el else "Unknown"
            
            # Description might be in a meta tag or specific div
            desc_el = soup.select_one("meta[name='description']")
            description = desc_el["content"] if desc_el else ""
            
            # Cover image
            img_el = soup.select_one("meta[property='og:image']")
            cover_image = img_el["content"] if img_el else None

            # Chapters
            chapters = []
            chapter_items = soup.select("a[class*='ChapterCard_chapterWrapper']")
            
            for item in chapter_items:
                chap_url = urljoin(self.base_url, item["href"])
                title_el = item.select_one("p[data-size='md']")
                date_el = item.select_one("p[data-size='xs']")

                if title_el:
                    chap_title = title_el.text.strip()
                    
                    # Try to extract number
                    number = "0"
                    if "Chapter" in chap_title:
                        parts = chap_title.split("Chapter")
                        if len(parts) > 1:
                            # Handle "Chapter 100 - Title"
                            number_part = parts[1].strip().split()[0]
                            number = number_part.replace("-", "")
                    
                    chapters.append({
                        'number': number,
                        'title': chap_title,
                        'url': chap_url,
                        'external_id': item["href"].split("/")[-1],
                        'published_at': date_el.text.strip() if date_el else None
                    })

            return {
                'title': title,
                'description': description,
                'cover_image': cover_image,
                'author': "Unknown",
                'status': "Unknown",
                'chapters': chapters
            }
        except Exception as e:
            logger.error(f"Error parsing Flame details: {e}")
            return None

    def get_chapter_images(self, chapter_url):
        # Placeholder for now
        return []

    def get_latest_updates(self):
        try:
            soup = self._get_soup(self.base_url)
            if not soup:
                return []

            results = []
            # Find the container with id="latest"
            latest_container = soup.find("div", id="latest")
            if not latest_container:
                return []

            # The items are in grid columns - get ALL
            items = latest_container.select("div[class*='SeriesCard_chapterCardContainer']")

            for item in items:  # No limit
                try:
                    # Title and URL
                    title_el = item.select_one("h3 a")
                    if not title_el:
                        continue
                    
                    title = title_el.text.strip()
                    url = urljoin(self.base_url, title_el["href"])
                    
                    # Cover Image
                    img_el = item.select_one("img")
                    cover_image = img_el["src"] if img_el else None
                    if cover_image and cover_image.startswith("/"):
                        cover_image = urljoin(self.base_url, cover_image)

                    # Latest Chapter
                    chapter_el = item.select_one("div[class*='SeriesCard_chapterList'] a")
                    if not chapter_el:
                         chapter_links = item.select("a[href*='chapter']")
                         if chapter_links:
                             chapter_el = chapter_links[0]

                    latest_chapter = chapter_el.text.strip() if chapter_el else "Unknown"
                    
                    # Time
                    published_at = "Unknown"

                    results.append({
                        'title': title,
                        'url': url,
                        'cover_image': cover_image,
                        'latest_chapter': latest_chapter,
                        'published_at': published_at,
                        'source': 'flame'
                    })
                except Exception as e:
                    continue
            
            return results
        except Exception as e:
            logger.error(f"Error getting Flame latest updates: {e}")
            return []
