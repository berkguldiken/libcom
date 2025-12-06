import requests
from bs4 import BeautifulSoup
from urllib.parse import urljoin
from .base import BaseScraper
import logging
import re
import json

logger = logging.getLogger(__name__)

class AsuraScraper(BaseScraper):
    """
    AsuraScans scraper based on Mihon/Tachiyomi extension
    Reference: https://github.com/keiyoushi/extensions-source/tree/main/src/en/asurascans
    """
    def __init__(self):
        super().__init__("https://asuracomic.net")
        self.api_url = "https://gg.asuracomic.net/api"
        self.headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Referer": f"{self.base_url}/"
        }

    def _get_soup(self, url):
        """Fetch and parse HTML"""
        try:
            response = requests.get(url, headers=self.headers, timeout=15)
            response.raise_for_status()
            return BeautifulSoup(response.text, "html.parser")
        except requests.RequestException as e:
            logger.error(f"Error fetching {url}: {e}")
            return None

    def search(self, query):
        """Search for manga by name"""
        url = f"{self.base_url}/series?name={query}"
        soup = self._get_soup(url)
        if not soup:
            return []

        results = []
        items = soup.select("div.grid > a[href]")
        
        for element in items:
            try:
                title_el = element.select_one("div.block > span.block")
                if not title_el:
                    continue
                    
                title = title_el.get_text(strip=True)
                url = urljoin(self.base_url, element.get('href', ''))
                
                img_el = element.select_one("img")
                cover_image = img_el.get('src') if img_el else None
                
                external_id = element.get('href', '').split('/')[-1]

                results.append({
                    'title': title,
                    'url': url,
                    'cover_image': cover_image,
                    'external_id': external_id
                })
            except Exception as e:
                logger.warning(f"Error parsing search result: {e}")
                continue
        
        return results

    def get_manga_details(self, manga_url):
        """Get detailed manga information"""
        soup = self._get_soup(manga_url)
        if not soup:
            logger.error(f"Failed to fetch soup for {manga_url}")
            return None

        try:
            title_el = soup.select_one("span.text-xl.font-bold, h3.truncate")
            if not title_el:
                logger.error(f"Title not found for {manga_url}")
                # Log preview of the page to debug (e.g. Cloudflare, 404, changed layout)
                body = soup.select_one("body")
                if body:
                    preview = body.get_text()[:500].replace('\n', ' ')
                    logger.error(f"Page content preview: {preview}")
                return None
            title = title_el.get_text(strip=True)
            
            desc_el = soup.select_one("span.font-medium.text-sm")
            description = desc_el.text.strip() if desc_el else ""
            
            img_el = soup.select_one("img[alt='poster']")
            cover_image = img_el.get('src') if img_el else None

            author = "Unknown"
            author_divs = soup.select("div.grid > div")
            for div in author_divs:
                h3_tags = div.select("h3")
                if len(h3_tags) >= 2:
                    if "Author" in h3_tags[0].get_text():
                        author = h3_tags[1].get_text(strip=True)
                        break

            status = "Unknown"
            status_divs = soup.select("div.flex")
            for div in status_divs:
                h3_tags = div.select("h3")
                if len(h3_tags) >= 2:
                    if "Status" in h3_tags[0].get_text():
                        status_text = h3_tags[1].get_text(strip=True)
                        status_map = {
                            "Ongoing": "Ongoing",
                            "Season End": "Ongoing",
                            "Hiatus": "Hiatus",
                            "Completed": "Completed",
                            "Dropped": "Cancelled"
                        }
                        status = status_map.get(status_text, status_text)
                        break

            chapters = []
            chapter_items = soup.select("div.scrollbar-thumb-themecolor > div.group")
            
            for element in chapter_items:
                try:
                    link_el = element.select_one("a")
                    if not link_el:
                        continue
                    
                    h3_el = element.select_one("h3")
                    if not h3_el:
                        continue
                    
                    ch_number = h3_el.get_text(strip=True)
                    
                    title_spans = element.select("h3 > span")
                    ch_title = " ".join([span.get_text(strip=True) for span in title_spans])
                    
                    if ch_title:
                        full_title = f"{ch_number} - {ch_title}"
                    else:
                        full_title = ch_number
                    
                    number = "0"
                    if "Chapter" in ch_number:
                        parts = ch_number.split("Chapter")
                        if len(parts) > 1:
                            num_part = parts[1].strip().split()[0]
                            number = num_part
                    
                    ch_url = urljoin(self.base_url, link_el.get('href', ''))
                    # Fix for missing /series/ in href
                    if "/series/" not in ch_url and "asuracomic.net" in ch_url:
                        # Check if it looks like slug/chapter/x
                        path = ch_url.replace(self.base_url, "")
                        if path.startswith("/") and not path.startswith("/series/"):
                            ch_url = f"{self.base_url}/series{path}"
                        elif not path.startswith("/") and not path.startswith("series/"):
                            ch_url = f"{self.base_url}/series/{path}"
                    external_id = link_el.get('href', '').split('/')[-1]
                    
                    # Date extraction
                    date_el = element.select_one("h3.text-xs")
                    published_at_str = date_el.get_text(strip=True) if date_el else None
                    
                    # Set to None to avoid Django datetime format errors (we use published_at_str now)
                    published_at = None
                    
                    chapters.append({
                        'number': self.format_chapter_number(number),
                        'title': full_title,
                        'url': ch_url,
                        'external_id': external_id,
                        'published_at': published_at,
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
            logger.error(f"Error parsing Asura manga details: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return None

    def get_chapter_images(self, chapter_url):
        """Get chapter image URLs by parsing Next.js script data"""
        try:
            soup = self._get_soup(chapter_url)
            if not soup:
                return []

            # Parse Next.js data
            # The data is in scripts like self.__next_f.push(...)
            # We need to find the one containing "pages":[...]
            
            script_tags = soup.find_all("script")
            
            pages_json = None
            
            for script in script_tags:
                content = script.string or ""
                if "self.__next_f.push" in content and "pages" in content:
                    # Look for \"pages\":[...] pattern
                    # The content is a JS string, so quotes are escaped
                    match = re.search(r'\\"pages\\":(\[.*?\])', content)
                    if match:
                        pages_json = match.group(1)
                        break
            
            if not pages_json:
                logger.error("Could not find pages data in scripts")
                return []
            
            # Unescape the JSON string
            pages_json_str = pages_json.replace('\\"', '"')
            pages = json.loads(pages_json_str)
            
            images = []
            for page in pages:
                if isinstance(page, dict) and 'url' in page:
                    images.append(page['url'])
            
            return images
            
        except Exception as e:
            logger.error(f"Error parsing chapter images: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return []

    def get_latest_updates(self, page=1):
        """Get latest manga updates"""
        try:
            url = f"{self.base_url}/series?genres=&status=-1&types=-1&order=update&page={page}"
            soup = self._get_soup(url)
            if not soup:
                return []

            results = []
            items = soup.select("div.grid > a[href]")
            
            for element in items:
                try:
                    title_el = element.select_one("div.block > span.block")
                    if not title_el:
                        continue
                    
                    title = title_el.get_text(strip=True)
                    url = urljoin(self.base_url, element.get('href', ''))
                    
                    img_el = element.select_one("img")
                    cover_image = img_el.get('src') if img_el else None

                    #Extract latest chapter - look for spans containing "Chapter"
                    latest_chapter = "Updated"
                    all_spans = element.find_all("span")
                    for span in all_spans:
                        text = span.get_text(strip=True)
                        if text.startswith("Chapter"):
                            latest_chapter = text
                            # Fix spacing if missing (e.g., "Chapter128" -> "Chapter 128")
                            if latest_chapter.startswith("Chapter") and len(latest_chapter) > 7 and latest_chapter[7].isdigit():
                                latest_chapter = "Chapter " + latest_chapter[7:]
                            break
                    
                    # For Asura, we don't have reliable date info in the grid, use "Recently"
                    published_at = "Recently"
                    
                    external_id = element.get('href', '').split('/')[-1]

                    results.append({
                        'title': title,
                        'url': url,
                        'cover_image': cover_image,
                        'latest_chapter': latest_chapter,
                        'published_at': published_at,
                        'source': 'asura',
                        'external_id': external_id
                    })
                except Exception as e:
                    continue
            
            return results
        except Exception as e:
            logger.error(f"Error getting Asura latest updates: {e}")
            return []
