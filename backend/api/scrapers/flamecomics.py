import requests
from bs4 import BeautifulSoup
import json
import re
from .base import BaseScraper
import logging

logger = logging.getLogger(__name__)

class FlameComicsScraper(BaseScraper):
    """
    FlameComics scraper - Next.js API-based
    Reference: keiyoushi/extensions-source/src/en/flamecomics
    """
    def __init__(self):
        super().__init__("https://flamecomics.xyz")
        self.cdn = "https://cdn.flamecomics.xyz"
        self.headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            "Referer": f"{self.base_url}/"
        }
        self._build_id = None
    
    @property
    def build_id(self):
        """Get or fetch build ID"""
        if not self._build_id:
            self._build_id = self._fetch_build_id()
        return self._build_id
    
    def _fetch_build_id(self):
        """Fetch Next.js buildId from homepage"""
        try:
            response = requests.get(self.base_url, headers=self.headers, timeout=15)
            response.raise_for_status()
            soup = BeautifulSoup(response.text, "html.parser")
            
            # Find __NEXT_DATA__ script
            next_data_script = soup.find('script', {'id': '__NEXT_DATA__'})
            if not next_data_script:
                raise Exception("Failed to find __NEXT_DATA__")
            
            data = json.loads(next_data_script.string)
            return data['buildId']
        except Exception as e:
            logger.error(f"Error fetching build ID: {e}")
            return "default_build_id"  # Fallback
    
    def _api_request(self, endpoint, params=None, retry_on_404=True):
        """Make API request with buildId"""
        url = f"{self.base_url}/_next/data/{self.build_id}/{endpoint}"
        
        try:
            response = requests.get(url, params=params, headers=self.headers, timeout=15)
            
            # If 404 and HTML, buildId is outdated
            if response.status_code == 404 and retry_on_404:
                content_type = response.headers.get('Content-Type', '')
                if 'text/html' in content_type:
                    logger.info("BuildId outdated, refetching...")
                    self._build_id = None  # Reset
                    # Retry once
                    url = f"{self.base_url}/_next/data/{self.build_id}/{endpoint}"
                    response = requests.get(url, params=params, headers=self.headers, timeout=15)
            
            response.raise_for_status()
            return response.json()
        except Exception as e:
            logger.error(f"API request error for {endpoint}: {e}")
            return None
    
    def search(self, query):
        """Search manga"""
        # Remove special characters and lowercase
        clean_query = re.sub(r'[^A-Za-z0-9 ]', '', query.lower())
        
        # Search uses browse.json
        data = self._api_request("browse.json")
        if not data:
            return []
        
        series_list = data.get('pageProps', {}).get('series', [])
        
        # Filter by query
        results = []
        for series in series_list:
            if not series.get('series_id'):
                continue
            
            # Check if query matches title or alt titles
            titles = [series['title']]
            if series.get('altTitles'):
                titles.extend(series['altTitles'])
            
            match = False
            for title in titles:
                clean_title = re.sub(r'[^A-Za-z0-9 ]', '', title.lower())
                if clean_query in clean_title:
                    match = True
                    break
            
            if not match:
                continue
            
            results.append({
                'title': series['title'],
                'url': f"{self.base_url}/series/{series['series_id']}",
                'cover_image': self._get_cover_url(series),
                'external_id': str(series['series_id'])
            })
        
        return results[:20]  # Limit results
    
    def _get_cover_url(self, series):
        """Build cover image URL"""
        return f"{self.cdn}/uploads/images/series/{series['series_id']}/{series['cover']}?{series['last_edit']}"
    
    def get_manga_details(self, manga_url):
        """Get manga details"""
        series_id = manga_url.split('/')[-1]
        
        data = self._api_request(f"series/{series_id}.json", params={'id': series_id})
        if not data:
            return None
        
        try:
            series = data['pageProps']['series']
            chapters_data = data['pageProps']['chapters']
            
            # Parse description HTML
            description = ""
            if series.get('description'):
                from bs4 import BeautifulSoup
                desc_soup = BeautifulSoup(series['description'], "html.parser")
                description = desc_soup.get_text(strip=True)
            
            # Status mapping
            status_map = {
                "ongoing": "Ongoing",
                "dropped": "Cancelled",
                "hiatus": "Hiatus",
                "completed": "Completed"
            }
            status = status_map.get(series.get('status', '').lower(), "Unknown")
            
            # Chapters
            chapters = []
            for ch in chapters_data:
                # Use utility function to format chapter number
                ch_number = self.format_chapter_number(ch['chapter'])
                
                ch_title = f"Chapter {ch_number}"
                if ch.get('title'):
                    ch_title += f" - {ch['title']}"
                
                chapters.append({
                    'number': ch_number,
                    'title': ch_title,
                    'url': f"{self.base_url}/series/{ch['series_id']}/{ch['token']}",
                    'external_id': ch['token'],
                    'published_at': None,
                    'published_at_str': None
                })
            
            return {
                'title': series['title'],
                'description': description,
                'cover_image': self._get_cover_url(series),
                'author': ', '.join(series.get('author', [])) if series.get('author') else "Unknown",
                'status': status,
                'chapters': chapters
            }
        except Exception as e:
            logger.error(f"Error parsing FlameComics details: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return None
    
    def get_chapter_images(self, chapter_url):
        """Get chapter images"""
        # Extract series_id and token from URL
        parts = chapter_url.replace(self.base_url, '').strip('/').split('/')
        if len(parts) < 3:
            logger.error(f"Invalid chapter URL format: {chapter_url}")
            return []
        
        series_id = parts[1]
        token = parts[2]
        
        data = self._api_request(
            f"series/{series_id}/{token}.json",
            params={'id': series_id, 'token': token}
        )
        if not data:
            return []
        
        try:
            chapter = data['pageProps']['chapter']
            images = []
            
            # Images can be a dict or list
            image_data = chapter.get('images', {})
            if isinstance(image_data, dict):
                image_list = list(image_data.values())
            else:
                image_list = image_data
            
            for img in image_list:
                if isinstance(img, dict) and 'name' in img:
                    img_url = f"{self.cdn}/uploads/images/series/{series_id}/{token}/{img['name']}?{chapter['release_date']}"
                    images.append(img_url)
            
            return images
        except Exception as e:
            logger.error(f"Error parsing chapter images: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return []
    
    def get_latest_updates(self, page=1):
        """Get latest updates"""
        data = self._api_request("index.json")
        if not data:
            return []
        
        try:
            latest_entries = data['pageProps']['latestEntries']['blocks'][0]['series']
            
            results = []
            for series in latest_entries:
                # Extract latest chapter from chapters array
                latest_chapter = "Updated"
                published_at = "Recently"
                
                if series.get('chapters') and len(series['chapters']) > 0:
                    # First chapter in the array is the latest
                    latest_ch = series['chapters'][0]
                    ch_num = self.format_chapter_number(latest_ch['chapter'])
                    latest_chapter = f"Chapter {ch_num}"
                    
                    # Extract UTC timestamp from release_date
                    if latest_ch.get('release_date'):
                        from datetime import datetime, timezone
                        try:
                            timestamp = int(latest_ch['release_date'])
                            dt = datetime.fromtimestamp(timestamp, tz=timezone.utc)
                            published_at = dt.isoformat()
                        except (ValueError, TypeError):
                            pass
                
                results.append({
                    'title': series['title'],
                    'url': f"{self.base_url}/series/{series['series_id']}",
                    'cover_image': self._get_cover_url(series),
                    'latest_chapter': latest_chapter,
                    'published_at': published_at,
                    'source': 'flamecomics'
                })
            
            return results
        except Exception as e:
            logger.error(f"Error getting FlameComics latest updates: {e}")
            return []
