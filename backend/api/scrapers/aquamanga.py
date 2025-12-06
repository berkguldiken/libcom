import requests
from bs4 import BeautifulSoup
from urllib.parse import urljoin
from .base import BaseScraper
import logging
import random
import base64
import re
import time

logger = logging.getLogger(__name__)

class AquaMangaScraper(BaseScraper):
    """
    AquaManga scraper - Custom WordPress theme
    """
    def __init__(self):
        super().__init__("https://aquareader.net")
        self.session = requests.Session()
        self.headers = self._build_headers()
        self.session.headers.update(self.headers)
        self._initialized = False
    
    def _build_headers(self):
        """Build headers with randomized X-Requested-With for anti-bot"""
        encoded_packages = (
            "ICAgSUFBZ0FFa0FRd0JCQUdjQVNRQkRBRUVBWndCUkFGVUFUZ0JDQUZFQVZRQnNBRUlBVVFCWEFHUUFRZ0JSQURBQVJ"
            "nQkNBRk1BVlFCR0FFSUFXZ0F3QUVZQVJBQlJBRlVBUmdCVUFGVUFWUUJLQUVVQVVRQlZBRllBUmdCUkFGWUFjQUF6QUZ"
        )
        
        try:
            decoded = base64.b64decode(encoded_packages).decode('utf-8').strip()
            random_length = random.randint(13, 21)
            start_idx = random.randint(0, max(0, len(decoded) - random_length))
            random_value = decoded[start_idx:start_idx + random_length] if len(decoded) >= random_length else "com.android.chrome"
        except Exception:
            random_value = "com.android.chrome"
        
        x_requested_with = "org.chromium.chrome" if random.randint(1, 10) == 1 else random_value
        
        return {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Accept-Encoding": "gzip, deflate, br",
            "Connection": "keep-alive",
            "Referer": f"{self.base_url}/",
            "Sec-Ch-Ua": '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
            "Sec-Ch-Ua-Mobile": "?0",
            "Sec-Ch-Ua-Platform": '"Windows"',
            "Sec-Fetch-Dest": "document",
            "Sec-Fetch-Mode": "navigate",
            "Sec-Fetch-Site": "same-origin",
            "Sec-Fetch-User": "?1",
            "Upgrade-Insecure-Requests": "1",
            "X-Requested-With": x_requested_with,
            "Cache-Control": "max-age=0"
        }
    
    def _initialize_session(self):
        """Visit homepage first to establish cookies and session"""
        if self._initialized:
            return
        try:
            logger.info("Initializing AquaManga session by visiting homepage...")
            response = self.session.get(self.base_url, timeout=15)
            if response.status_code == 200:
                self._initialized = True
                logger.info("Session initialized successfully")
            time.sleep(1)  # Small delay after homepage visit
        except Exception as e:
            logger.warning(f"Failed to initialize session: {e}")
    
    def _get_soup(self, url):
        """Fetch and parse HTML with retry logic"""
        # Initialize session on first use
        self._initialize_session()
        
        max_retries = 3
        for attempt in range(max_retries):
            try:
                if attempt > 0:
                    # Add delay between retries, increasing with each attempt
                    delay = random.uniform(1.5, 3.0) * attempt
                    logger.info(f"Waiting {delay:.1f}s before retry...")
                    time.sleep(delay)
                
                response = self.session.get(url, timeout=15, allow_redirects=True)
                response.raise_for_status()
                return BeautifulSoup(response.text, "html.parser")
            except requests.exceptions.HTTPError as e:
                if e.response.status_code == 403:
                    logger.warning(f"403 Forbidden on attempt {attempt + 1}/{max_retries} for {url}")
                    if attempt < max_retries - 1:
                        # Rebuild headers with new randomization
                        self.headers = self._build_headers()
                        self.session.headers.update(self.headers)
                        continue
                logger.error(f"HTTP error fetching {url}: {e}")
                return None
            except requests.RequestException as e:
                logger.error(f"Error fetching {url}: {e}")
                return None
        return None
    
    def search(self, query):
        """Search for manga"""
        url = f"{self.base_url}/?s={query}&post_type=wp-manga"
        soup = self._get_soup(url)
        if not soup:
            return []
        
        results = []
        items = soup.select("div.page-item-detail")
        
        for item in items:
            try:
                link = item.select_one("h3 a, h5 a, .item-thumb a")
                if not link:
                    continue
                
                title_el = item.select_one("h3 a, h5 a")
                title = title_el.get_text(strip=True) if title_el else link.get('title', 'Unknown')
                manga_url = link.get('href', '')
                
                img = item.select_one("img")
                cover_image = img.get('data-src') or img.get('src') if img else None
                
                external_id = manga_url.split('/')[-2] if manga_url.endswith('/') else manga_url.split('/')[-1]
                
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
            title_el = soup.select_one("div.post-title h1, h1.entry-title")
            title = title_el.get_text(strip=True) if title_el else "Unknown"
            
            # Description
            desc_el = soup.select_one("div.summary__content p, div.description-summary p, div.description p")
            description = desc_el.get_text(strip=True) if desc_el else ""
            
            # Cover
            img_el = soup.select_one("div.summary_image img, .tab-summary img")
            cover_image = img_el.get('data-src') or img_el.get('src') if img_el else None
            
            # Author
            author_el = soup.select_one("div.author-content a, .author a")
            author = author_el.get_text(strip=True) if author_el else "Unknown"
            
            # Status
            status_el = soup.select_one("div.post-status div.summary-content")
            status_text = status_el.get_text(strip=True) if status_el else "Unknown"
            status_map = {
                "OnGoing": "Ongoing",
                "Ongoing": "Ongoing",  
                "Completed": "Completed",
                "Hiatus": "Hiatus",
                "Dropped": "Cancelled"
            }
            status = status_map.get(status_text, status_text)
            
            # Chapters
            chapters = []
            seen_ids = set()
            chapter_items = soup.select("li.wp-manga-chapter, .chapter-item")
            
            for item in chapter_items:
                try:
                    link = item.select_one("a")
                    if not link:
                        continue
                    
                    ch_url = link.get('href', '')
                    ch_title = link.get_text(strip=True)
                    
                    # Extract chapter number
                    number_match = re.search(r'chapter[- ](\d+(?:\.\d+)?)', ch_title, re.IGNORECASE)
                    number = number_match.group(1) if number_match else "0"
                    
                    # Date
                    date_el = item.select_one("span.chapter-release-date, .chapter-time")
                    published_at_str = date_el.get_text(strip=True) if date_el else None
                    
                    external_id = ch_url.split('/')[-2] if ch_url.endswith('/') else ch_url.split('/')[-1]
                    
                    if external_id in seen_ids:
                        continue
                    seen_ids.add(external_id)
                    
                    chapters.append({
                        'number': number,
                        'title': ch_title,
                        'url': ch_url,
                        'external_id': external_id,
                        'published_at': None,
                        'published_at_str': published_at_str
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
            logger.error(f"Error parsing AquaManga details: {e}")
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
            img_elements = soup.select("div.page-break img, div.reading-content img, .chapter-content img")
            
            for img in img_elements:
                img_url = img.get('data-src') or img.get('src')
                if img_url and img_url.startswith('http'):
                    images.append(img_url.strip())
            
            return images
        except Exception as e:
            logger.error(f"Error parsing chapter images: {e}")
            return []
    
    def get_latest_updates(self, page=1):
        """Get latest updates"""
        try:
            url = f"{self.base_url}/"
            soup = self._get_soup(url)
            if not soup:
                return []
            
            results = []
            items = soup.select("div.page-item-detail")
            
            for item in items:
                try:
                    # Title and URL
                    link = item.select_one("h3 a, h5 a, .item-thumb a")
                    if not link:
                        continue
                    
                    manga_url = link.get('href', '')
                    title_el = item.select_one("h3 a, h5 a")
                    title = title_el.get_text(strip=True) if title_el else link.get('title', 'Unknown')
                    
                    # Cover image
                    img = item.select_one("img")
                    cover_image = img.get('data-src') or img.get('src') if img else None
                    
                    # Latest chapter
                    latest_ch_el = item.select_one(".chapter-item a, .list-chapter .chapter-item:first-child a")
                    latest_chapter = latest_ch_el.get_text(strip=True) if latest_ch_el else "Latest"
                    
                    results.append({
                        'title': title,
                        'url': manga_url,
                        'cover_image': cover_image,
                        'latest_chapter': latest_chapter,
                        'published_at': "Recently",
                        'source': 'aquamanga'
                    })
                except Exception as e:
                    logger.warning(f"Error parsing latest update item: {e}")
                    continue
            
            return results
        except Exception as e:
            logger.error(f"Error getting AquaManga latest updates: {e}")
            return []
