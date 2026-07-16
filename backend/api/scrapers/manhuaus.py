import requests
from bs4 import BeautifulSoup
from .base import BaseScraper
import logging
import re
import json

logger = logging.getLogger(__name__)

class ManhuaUSScraper(BaseScraper):
    """
    ManhuaUS scraper - Madara WordPress theme
    """
    def __init__(self):
        super().__init__("https://manhuaus.club")
        self.session = requests.Session()
        self.headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Referer": f"{self.base_url}/",
        }
        self.session.headers.update(self.headers)

    @staticmethod
    def _canonicalize_url(url):
        """Keep existing ManhuaUS records usable after the domain move."""
        if not url:
            return url
        return url.replace("https://manhuaus.com", "https://manhuaus.club").replace(
            "http://manhuaus.com", "https://manhuaus.club"
        )
    
    def _get_soup(self, url):
        """Fetch and parse HTML"""
        try:
            response = self.session.get(url, timeout=15, allow_redirects=True)
            response.raise_for_status()
            return BeautifulSoup(response.text, "html.parser")
        except requests.RequestException as e:
            logger.error(f"Error fetching {url}: {e}")
            return None
    
    def search(self, query):
        """Search for manga using Madara search"""
        from urllib.parse import urlencode
        url = f"{self.base_url}/?{urlencode({'s': query, 'post_type': 'wp-manga'})}"
        soup = self._get_soup(url)
        if not soup:
            return []
        
        results = []
        # Madara search selector
        items = soup.select("div.c-tabs-item__content, .manga__item")
        
        for item in items:
            try:
                link = item.select_one("div.post-title a")
                if not link:
                    continue
                
                title = link.get_text(strip=True)
                manga_url = link.get('href', '')
                
                img = item.select_one("img")
                cover_image = None
                if img:
                    cover_image = img.get('data-src') or img.get('src')
                
                external_id = manga_url.rstrip('/').split('/')[-1]
                
                results.append({
                    'title': title,
                    'url': manga_url,
                    'cover_image': cover_image,
                    'external_id': external_id
                })
            except Exception as e:
                logger.warning(f"Error parsing search result: {e}")
                continue
        
        return results
    
    def get_manga_details(self, manga_url):
        """Get manga details using Madara selectors"""
        manga_url = self._canonicalize_url(manga_url)
        soup = self._get_soup(manga_url)
        if not soup:
            return None
        
        try:
            # Title
            title_el = soup.select_one("div.post-title h1, h1")
            title = title_el.get_text(strip=True) if title_el else "Unknown"
            
            # Description
            desc_el = soup.select_one(
                "div.description-summary div.summary__content, div.summary_content, "
                "meta[name='description']"
            )
            description = desc_el.get_text(strip=True) if desc_el else ""
            if desc_el and desc_el.name == "meta":
                description = desc_el.get("content", "")
            
            # Cover
            img_el = soup.select_one("div.summary_image img, img.wp-post-image, meta[property='og:image']")
            cover_image = None
            if img_el:
                cover_image = img_el.get('data-src') or img_el.get('src') or img_el.get('content')
            
            # Author
            author_el = soup.select_one("div.author-content a")
            author = author_el.get_text(strip=True) if author_el else "Unknown"
            
            # Status
            status_el = soup.select_one("div.summary-content")
            status_text = status_el.get_text(strip=True) if status_el else "Unknown"
            status_map = {
                "ongoing": "Ongoing",
                "completed": "Completed",
                "on hold": "Hiatus",
                "canceled": "Cancelled"
            }
            status = "Unknown"
            for key, value in status_map.items():
                if key in status_text.lower():
                    status = value
                    break
            
            # Get chapters via AJAX endpoint
            chapters = self._get_chapters_ajax(manga_url)
            
            return {
                'title': title,
                'description': description,
                'cover_image': cover_image,
                'author': author,
                'status': status,
                'url': manga_url,
                'external_id': manga_url.rstrip('/').split('/')[-1],
                'chapters': chapters
            }
        except Exception as e:
            logger.error(f"Error parsing ManhuaUS details: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return None
    
    def _get_chapters_ajax(self, manga_url):
        """Get chapters using Madara AJAX endpoint"""
        try:
            # The current ManhuaUS theme embeds its chapter list in this JSON block.
            manga_soup = self._get_soup(manga_url)
            data_script = manga_soup.select_one("script#mk-chapters-data") if manga_soup else None
            if data_script:
                data = json.loads(data_script.string or data_script.get_text())
                chapters = []
                for item in data.get("items", []):
                    if item.get("lk") or not item.get("url"):
                        continue
                    number = self.format_chapter_number(item.get("num", "0"))
                    chapter_url = item["url"]
                    chapters.append({
                        "number": number,
                        "title": item.get("name") or f"Chapter {number}",
                        "url": chapter_url,
                        "external_id": str(item.get("id") or chapter_url.rstrip("/").split("/")[-1]),
                        "published_at": None,
                        "published_at_str": item.get("ago"),
                    })
                if chapters:
                    return chapters

            # Extract manga ID from URL
            manga_id_match = re.search(r'/manga/([^/]+)', manga_url)
            if not manga_id_match:
                return []
            
            # Try AJAX endpoint
            ajax_url = f"{self.base_url}/wp-admin/admin-ajax.php"
            data = {
                'action': 'manga_get_chapters',
                'manga': manga_id_match.group(1)
            }
            
            response = self.session.post(ajax_url, data=data, timeout=15)
            if response.ok:
                soup = BeautifulSoup(response.text, "html.parser")
                return self._parse_chapters(soup)
            
            # Fallback to parsing from manga page
            soup = self._get_soup(manga_url)
            return self._parse_chapters(soup) if soup else []
            
        except Exception as e:
            logger.error(f"Error getting chapters: {e}")
            return []
    
    def _parse_chapters(self, soup):
        """Parse chapters from HTML"""
        chapters = []
        seen_ids = set()
        chapter_items = soup.select("li.wp-manga-chapter, a[href*='/chapter-']")
        
        for item in chapter_items:
            try:
                link = item.select_one("a")
                if not link:
                    continue
                
                ch_url = link.get('href', '')
                if not ch_url:
                    continue
                title_el = item.select_one(".chapternum, .chapter-name") or link
                ch_title = title_el.get_text(" ", strip=True)
                
                # Extract chapter number from title or URL
                number = "0"
                # Try extracting from title first
                number_match = re.search(r'chapter\s*[- ]?\s*(\d+(?:\.\d+)?)', ch_title, re.IGNORECASE)
                if number_match:
                    number = number_match.group(1)
                else:
                    # Fallback: extract from URL (chapter-88 or chapter88)
                    url_match = re.search(r'chapter-?(\d+(?:\.\d+)?)', ch_url, re.IGNORECASE)
                    if url_match:
                        number = url_match.group(1)
                
                external_id = ch_url.rstrip('/').split('/')[-1]
                
                if external_id in seen_ids:
                    continue
                seen_ids.add(external_id)
                
                chapters.append({
                    'number': number,
                    'title': ch_title,
                    'url': ch_url,
                    'external_id': external_id,
                    'published_at': None
                })
            except Exception as e:
                logger.warning(f"Error parsing chapter: {e}")
                continue
        
        return chapters
    
    def get_chapter_images(self, chapter_url):
        """Get chapter images"""
        chapter_url = self._canonicalize_url(chapter_url)
        soup = self._get_soup(chapter_url)
        if not soup:
            return []
        
        try:
            images = []
            # Try multiple selectors for different page layouts
            img_elements = soup.select("div.page-break img, div.reading-content img, .wp-manga-chapter-img, .reading-content .page-break img, img.wp-manga-chapter-img")
            
            for img in img_elements:
                # Try various lazy-load attributes
                img_url = (
                    img.get('data-src') or 
                    img.get('data-lazy-src') or 
                    img.get('data-original') or
                    img.get('src')
                )
                
                if img_url:
                    img_url = img_url.strip()
                    if img_url.startswith('http') and 'loading' not in img_url.lower():
                        images.append(img_url)
            # If no images found or very few images found (lazy loading), try extracting from script tags
            if len(images) < 3:
                for script in soup.find_all('script'):
                    if script.string:
                        content = script.string
                        # Check for common Madara theme variables
                        if 'chapter_preloaded_images' in content or 'actual_images' in content:
                            matches = re.findall(r'"(https?://[^"]+\.(?:jpg|jpeg|png|webp|gif))"', content, re.IGNORECASE)
                            for url in matches:
                                # Avoid low-res thumbnails
                                if url not in images and '150x150' not in url and '300x300' not in url:
                                    images.append(url)
            
            return images
        except Exception as e:
            logger.error(f"Error parsing chapter images: {e}")
            return []
    
    def get_latest_updates(self, page=1):
        """Get latest updates"""
        try:
            url = f"{self.base_url}/" if page == 1 else f"{self.base_url}/manga/?m_orderby=latest&page={page}"
            soup = self._get_soup(url)
            if not soup:
                return []
            
            results = []
            items = soup.select("#latestWrap .gcard-w")

            if items:
                results = []
                for item in items:
                    link = item.select_one("a.gcard")
                    if not link:
                        continue
                    manga_url = link.get("href", "")
                    title_el = item.select_one(".g-t")
                    title = link.get("title") or (title_el.get_text(strip=True) if title_el else "Unknown")
                    img = item.select_one("img")
                    chapter_link = item.select_one("a.gc-ch")
                    chapter_label = chapter_link.select_one(".gc-cl") if chapter_link else None
                    time_label = chapter_link.select_one(".gc-ago") if chapter_link else None
                    results.append({
                        "title": title,
                        "url": manga_url,
                        "cover_image": (img.get("data-src") or img.get("src")) if img else None,
                        "latest_chapter": chapter_label.get_text(" ", strip=True) if chapter_label else "Latest",
                        "published_at": time_label.get_text(strip=True) if time_label else "Recently",
                        "source": "manhuaus",
                        "external_id": manga_url.rstrip("/").split("/")[-1],
                    })
                return results

            items = soup.select("div.page-item-detail")
            
            for item in items:
                try:
                    link = item.select_one("h3 a, h5 a")
                    if not link:
                        continue
                    
                    manga_url = link.get('href', '')
                    title = link.get_text(strip=True)
                    
                    img = item.select_one("img")
                    cover_image = None
                    if img:
                        cover_image = img.get('data-src') or img.get('src')
                    
                    # Extract latest chapter number from Madara chapter list
                    latest_chapter = "Latest"
                    chapter_link = item.select_one(".list-chapter .chapter a, .chapter-item a, .btn-link")
                    if chapter_link:
                        ch_text = chapter_link.get_text(strip=True)
                        match = re.search(r'(?:chapter|ch\.?)\s*(\d+(?:\.\d+)?)', ch_text, re.IGNORECASE)
                        if match:
                            latest_chapter = f"Ch. {match.group(1)}"
                        else:
                            latest_chapter = ch_text
                    
                    results.append({
                        'title': title,
                        'url': manga_url,
                        'cover_image': cover_image,
                        'latest_chapter': latest_chapter,
                        'published_at': "Recently",
                        'source': 'manhuaus'
                    })
                except Exception as e:
                    logger.warning(f"Error parsing latest update: {e}")
                    continue
            
            return results
        except Exception as e:
            logger.error(f"Error getting ManhuaUS latest updates: {e}")
            return []
