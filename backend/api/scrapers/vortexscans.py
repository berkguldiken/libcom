import requests
from bs4 import BeautifulSoup
from .base import BaseScraper
import logging
import json

logger = logging.getLogger(__name__)

class VortexScansScraper(BaseScraper):
    """
    Vortex Scans scraper - Iken API-based
    """
    def __init__(self):
        super().__init__("https://vortexscans.org")
        self.api_url = "https://api.vortexscans.org"
        self.session = requests.Session()
        self.headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "en-US,en;q=0.9",
            "Referer": f"{self.base_url}/",
        }
        self.session.headers.update(self.headers)
        self.per_page = 18
    
    def search(self, query):
        """Search for manga using API"""
        try:
            url = f"{self.api_url}/api/query"
            params = {
                'searchTerm': query.strip(),
                'page': 1,
                'perPage': self.per_page
            }
            
            response = self.session.get(url, params=params, timeout=15)
            response.raise_for_status()
            data = response.json()
            
            results = []
            for post in data.get('posts', []):
                if post.get('isNovel', False):
                    continue
                
                results.append({
                    'title': post.get('title', 'Unknown'),
                    'url': f"{self.base_url}/series/{post.get('slug', '')}#{post.get('id', '')}",
                    'cover_image': post.get('coverUrl'),
                    'external_id': str(post.get('id', ''))
                })
            
            return results
        except Exception as e:
            logger.error(f"Error searching Vortex Scans: {e}")
            return []
    
    def get_manga_details(self, manga_url):
        """Get manga details from API"""
        try:
            # Extract slug and ID from URL
            slug = manga_url.split('/series/')[-1].split('#')[0]
            post_id = manga_url.split('#')[-1] if '#' in manga_url else None
            
            if not post_id:
                # Search for manga by slug
                search_results = self.search(slug)
                if not search_results:
                    return None
                post_id = search_results[0]['external_id']
            
            # Get chapters from API
            chapters_url = f"{self.api_url}/api/chapters"
            params = {
                'postId': post_id,
                'skip': 0,
                'take': 900,
                'order': 'desc'
            }
            
            response = self.session.get(chapters_url, params=params, timeout=15)
            response.raise_for_status()
            data = response.json()
            
            post_data = data.get('post', {})
            
            # Parse chapters
            chapters = []
            for ch in post_data.get('chapters', []):
                # Skip locked/inaccessible chapters
                if not ch.get('isPublic', True):
                    continue
                if ch.get('isLocked', False):
                    continue
                
                chapter_num = ch.get('number', 0)
                chapters.append({
                    'number': str(chapter_num),
                    'title': ch.get('title', f"Chapter {chapter_num}"),
                    'url': f"{self.base_url}/series/{slug}/{ch.get('id', '')}",
                    'external_id': str(ch.get('id', '')),
                    'published_at': ch.get('publishedAt')
                })
            
            return {
                'title': post_data.get('title', 'Unknown'),
                'description': post_data.get('description', ''),
                'cover_image': post_data.get('coverUrl'),
                'author': post_data.get('author', {}).get('name', 'Unknown') if isinstance(post_data.get('author'), dict) else 'Unknown',
                'status': self._map_status(post_data.get('status', '')),
                'chapters': chapters
            }
        except Exception as e:
            logger.error(f"Error getting Vortex Scans details: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return None
    
    def _map_status(self,status):
        """Map API status to standard status"""
        status_map = {
            'ongoing': 'Ongoing',
            'completed': 'Completed',
            'hiatus': 'Hiatus',
            'cancelled': 'Cancelled'
        }
        return status_map.get(status.lower(), 'Unknown') if status else 'Unknown'
    
    def get_chapter_images(self, chapter_url):
        """Get chapter images by parsing HTML"""
        try:
            # Vortex Scans renders images client-side from JSON
            # We need to fetch the page and extract the images array from the NEXT_DATA script
            response = self.session.get(chapter_url, timeout=15)
            response.raise_for_status()
            soup = BeautifulSoup(response.text, "html.parser")
            
            # Find the script tag containing images data
            script_tag = soup.find("script", string=lambda t: t and "images" in t)
            if not script_tag:
                logger.warning("No images script found")
                return []
            
            script_content = script_tag.string
            
            # Extract the images array
            start_idx = script_content.find('"images"')
            if start_idx == -1:
                return []
            
            # Find the array start
            array_start = script_content.find('[', start_idx)
            if array_start == -1:
                return []
            
            # Find matching closing bracket
            depth = 1
            i = array_start + 1
            while i < len(script_content) and depth > 0:
                if script_content[i] == '[':
                    depth += 1
                elif script_content[i] == ']':
                    depth -= 1
                i += 1
            
            if depth != 0:
                return []
            
            array_str = script_content[array_start:i]
            
            # Parse the JSON array
            images_data = json.loads(array_str)
            
            # Extract URLs
            images = [img.get('url', '') for img in images_data if isinstance(img, dict) and img.get('url')]
            
            return images
        except Exception as e:
            logger.error(f"Error parsing Vortex Scans chapter images: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return []
    
    def get_latest_updates(self, page=1):
        """Get latest updates from API"""
        try:
            url = f"{self.api_url}/api/posts"
            params = {
                'page': page,
                'perPage': self.per_page,
                'tag': 'new',
                'isNovel': 'false'
            }
            
            response = self.session.get(url, params=params, timeout=15)
            response.raise_for_status()
            data = response.json()
            
            results = []
            for post in data.get('posts', []):
                if post.get('isNovel', False):
                    continue
                
                results.append({
                    'title': post.get('title', 'Unknown'),
                    'url': f"{self.base_url}/series/{post.get('slug', '')}#{post.get('id', '')}",
                    'cover_image': post.get('coverUrl'),
                    'latest_chapter': "Latest",
                    'published_at': "Recently",
                    'source': 'vortexscans'
                })
            
            return results
        except Exception as e:
            logger.error(f"Error getting Vortex Scans latest updates: {e}")
            return []
