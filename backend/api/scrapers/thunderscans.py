import requests
from bs4 import BeautifulSoup
from .base import BaseScraper
import logging
import re

logger = logging.getLogger(__name__)

class ThunderScansScraper(BaseScraper):
    """
    Thunder Scans scraper - MangaThemesia WordPress theme
    """
    def __init__(self):
        super().__init__("https://en-thunderscans.com")
        self.session = requests.Session()
        self.manga_path = "/comics"  # Thunder Scans uses /comics instead of /manga
        self.headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Referer": f"{self.base_url}/",
        }
        self.session.headers.update(self.headers)
    
    def _get_soup(self, url):
        """Fetch and parse HTML"""
        try:
            response = self.session.get(url, timeout=15)
            response.raise_for_status()
            return BeautifulSoup(response.text, "html.parser")
        except requests.RequestException as e:
            logger.error(f"Error fetching {url}: {e}")
            return None
    
    def search(self, query):
        """Search for manga"""
        url = f"{self.base_url}/?s={query}"
        soup = self._get_soup(url)
        if not soup:
            return []
        
        results = []
        # MangaThemesia uses similar selectors to Madara
        items = soup.select("div.bsx, div.listupd article")
        
        for item in items:
            try:
                link = item.select_one("a")
                if not link:
                    continue
                
                title_el = item.select_one(".tt, .entry-title")
                title = title_el.get_text(strip=True) if title_el else link.get('title', 'Unknown')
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
        """Get manga details"""
        soup = self._get_soup(manga_url)
        if not soup:
            return None
        
        try:
            # Title
            title_el = soup.select_one("h1.entry-title")
            title = title_el.get_text(" ", strip=True) if title_el else "Unknown"
            
            # Description
            desc_el = soup.select_one("div.entry-content, div[itemprop='description']")
            description = desc_el.get_text(strip=True) if desc_el else ""
            
            # Cover
            img_el = soup.select_one("div.thumb img")
            cover_image = None
            if img_el:
                cover_image = img_el.get('data-src') or img_el.get('src')
            
            # Author
            author_el = soup.select_one("span:-soup-contains('Author') + span, .infox span:-soup-contains('Author') i")
            author = author_el.get_text(strip=True) if author_el else "Unknown"
            
            # Status
            status_el = soup.select_one("span:-soup-contains('Status') + span, .infox span:-soup-contains('Status') i")
            status_text = status_el.get_text(strip=True) if status_el else "Unknown"
            status_map = {
                "ongoing": "Ongoing",
                "completed": "Completed",
                "hiatus": "Hiatus",
                "dropped": "Cancelled"
            }
            status = "Unknown"
            for key, value in status_map.items():
                if key in status_text.lower():
                    status = value
                    break
            
            # Chapters
            chapters = []
            seen_ids = set()
            # Try multiple selectors for different page layouts
            chapter_items = soup.select("#chapterlist li a, ul.clstyle li a, div.eph-num a, .chbox a")
            
            for item in chapter_items:
                try:
                    ch_url = item.get('href', '')
                    # Locked chapters are rendered as modal buttons without a URL.
                    if not ch_url or item.get('data-bs-target') == '#lockedChapterModal':
                        continue
                    title_el = item.select_one('.chapternum')
                    date_el = item.select_one('.chapterdate')
                    ch_title = title_el.get_text(" ", strip=True) if title_el else item.get_text(" ", strip=True)
                    
                    # Skip paid chapters (class 'paid')
                    if 'paid' in item.get('class', []):
                        continue
                    
                    # Extract chapter number from title or URL
                    number = "0"
                    # Try extracting from title first
                    number_match = re.search(r'chapter\s*[- ]?\s*(\d+(?:\.\d+)?)', ch_title, re.IGNORECASE)
                    if number_match:
                        number = number_match.group(1)
                    else:
                        # Fallback: extract from URL (chapter-18 or chapter18)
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
                        'published_at': None,
                        'published_at_str': date_el.get_text(" ", strip=True) if date_el else None
                    })
                except Exception as e:
                    logger.warning(f"Error parsing chapter: {e}")
                    continue
            
            return {
                'title': title,
                'description': description,
                'cover_image': cover_image,
                'author': author,
                'status': status,
                'chapters': chapters
            }
        except Exception as e:
            logger.error(f"Error parsing Thunder Scans details: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return None
    
    def get_chapter_images(self, chapter_url):
        """Get chapter images"""
        soup = self._get_soup(chapter_url)
        if not soup:
            return []
        
        try:
            images = []
            # Try regular image selectors first
            img_elements = soup.select("#readerarea img, div.rdminimal img, .reading-content img")
            
            for img in img_elements:
                img_url = img.get('data-src') or img.get('data-lazy-src') or img.get('src')
                if img_url and img_url.startswith('http') and 'loading' not in img_url.lower():
                    images.append(img_url.strip())
            
            # If no images found, try extracting from script tags
            if not images:
                import json
                for script in soup.find_all('script'):
                    if script.string and 'ts_reader' in script.string:
                        try:
                            # Extract JSON from ts_reader.run({...})
                            # Pattern matches: ts_reader.run({ ... })
                            json_match = re.search(r'ts_reader\.run\((.+?)\);', script.string)
                            if json_match:
                                json_data = json.loads(json_match.group(1))
                                # The sources array usually has one source with images
                                if 'sources' in json_data and len(json_data['sources']) > 0:
                                    images = json_data['sources'][0].get('images', [])
                                    # Normalize URLs
                                    images = [img.strip() for img in images if img and img.startswith('http')]
                        except Exception as e:
                            logger.error(f"Error parsing ts_reader JSON: {e}")
            
            return images
        except Exception as e:
            logger.error(f"Error parsing chapter images: {e}")
            return []
    
    def _extract_latest_date(self, item):
        date_el = item.select_one(".chapter-list .epxdate, .adds .epxdate, .epxdate, .chapterdate")
        raw = date_el.get_text(" ", strip=True) if date_el else ""
        if raw and re.fullmatch(
            r"\d+\s+(?:sec|second|min|minute|hour|day|week|month|year)s?",
            raw,
            re.IGNORECASE,
        ):
            return f"{raw} ago"
        return raw or "Recently"

    def get_latest_updates(self, page=1):
        """Get latest updates from homepage"""
        try:
            # Use homepage, not /comics - homepage has the latest-updates section with chapter info
            url = f"{self.base_url}/"
            soup = self._get_soup(url)
            if not soup:
                return []
            
            results = []
            # Select from the latest-updates section
            items = soup.select(".latest-updates .bsx, #manga-posts .bsx, div.bs.styletere .bsx")
            
            for item in items:
                try:
                    link = item.select_one("a")
                    if not link:
                        continue
                    
                    manga_url = link.get('href', '')
                    title_el = item.select_one(".tt, .bigor a, a")
                    title = title_el.get('title', '') or title_el.get_text(strip=True) if title_el else 'Unknown'
                    
                    img = item.select_one("img")
                    cover_image = None
                    if img:
                        cover_image = img.get('data-src') or img.get('src')
                    
                    # Extract latest chapter from chapter-list section
                    latest_chapter = "Latest"
                    # The chapter is in .chapter-list .adds .epxs
                    chapter_el = item.select_one(".chapter-list .epxs, .adds .epxs")
                    if chapter_el:
                        ch_text = chapter_el.get_text(strip=True)
                        # Try to extract chapter number
                        match = re.search(r'(?:chapter|ch\.?|ep\.?)\s*(\d+(?:\.\d+)?)', ch_text, re.IGNORECASE)
                        if match:
                            latest_chapter = f"Ch. {match.group(1)}"
                        elif ch_text and not ch_text.replace('.', '').isdigit():
                            latest_chapter = ch_text
                    
                    results.append({
                        'title': title,
                        'url': manga_url,
                        'cover_image': cover_image,
                        'latest_chapter': latest_chapter,
                        'published_at': self._extract_latest_date(item),
                        'source': 'thunderscans'
                    })
                except Exception as e:
                    logger.warning(f"Error parsing latest update: {e}")
                    continue
            
            return results
        except Exception as e:
            logger.error(f"Error getting Thunder Scans latest updates: {e}")
            return []
