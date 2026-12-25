import requests
from .base import BaseScraper
import logging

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
                    'title': post.get('postTitle', 'Unknown'),
                    'url': f"{self.base_url}/series/{post.get('slug', '')}#{post.get('id', '')}",
                    'cover_image': post.get('featuredImage'),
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
            
            # First, get manga info from search to get title, description, etc.
            search_url = f"{self.api_url}/api/query"
            search_params = {
                'searchTerm': slug.replace('-', ' '),
                'page': 1,
                'perPage': 5
            }
            search_response = self.session.get(search_url, params=search_params, timeout=15)
            search_response.raise_for_status()
            search_data = search_response.json()
            
            # Find the matching post
            manga_info = None
            for post in search_data.get('posts', []):
                if str(post.get('id')) == str(post_id) or post.get('slug') == slug:
                    manga_info = post
                    break
            
            if not manga_info:
                manga_info = search_data.get('posts', [{}])[0] if search_data.get('posts') else {}
            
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

            # The chapter endpoint now includes the parent series under each chapter.
            # The old search-by-slug fallback can miss hashed slugs, leaving the title
            # as Unknown even though the API already returned it.
            if not manga_info:
                first_chapter = (post_data.get('chapters') or [{}])[0]
                manga_info = first_chapter.get('mangaPost') or {}
            
            # Parse chapters
            chapters = []
            for ch in post_data.get('chapters', []):
                # Skip locked/inaccessible chapters
                if ch.get('isLocked', False):
                    continue
                if not ch.get('isAccessible', True):
                    continue
                
                chapter_num = ch.get('number', 0)
                chapter_title = ch.get('title', '')
                if not chapter_title:
                    chapter_title = f"Chapter {chapter_num}"
                
                chapters.append({
                    'number': str(chapter_num),
                    'title': chapter_title,
                    'url': f"{self.base_url}/series/{slug}/{ch.get('id', '')}",
                    'external_id': str(ch.get('id', '')),
                    'published_at': ch.get('createdAt')
                })
            
            return {
                'title': manga_info.get('postTitle', 'Unknown'),
                'description': manga_info.get('postContent', ''),
                'cover_image': manga_info.get('featuredImage'),
                'author': manga_info.get('author', 'Unknown'),
                'status': self._map_status(manga_info.get('seriesStatus', '')),
                'chapters': chapters
            }
        except Exception as e:
            logger.error(f"Error getting Vortex Scans details: {e}")
            import traceback
            logger.error(traceback.format_exc())
            return None
    
    def _map_status(self, status):
        """Map API status to standard status"""
        status_map = {
            'ongoing': 'Ongoing',
            'completed': 'Completed',
            'hiatus': 'Hiatus',
            'cancelled': 'Cancelled'
        }
        return status_map.get(status.lower(), 'Unknown') if status else 'Unknown'
    
    def get_chapter_images(self, chapter_url):
        """Get chapter images from API"""
        try:
            # Extract chapter ID from URL (last path segment)
            chapter_id = chapter_url.rstrip('/').split('/')[-1]
            
            # Use the chapter API endpoint
            api_url = f"{self.api_url}/api/chapter"
            params = {'chapterId': chapter_id}
            
            response = self.session.get(api_url, params=params, timeout=15)
            response.raise_for_status()
            data = response.json()
            
            chapter_data = data.get('chapter', {})
            images_data = chapter_data.get('images', [])
            
            # Sort by order and extract URLs
            images_data.sort(key=lambda x: x.get('order', 0))
            images = [img.get('url', '') for img in images_data if img.get('url')]
            
            return images
        except Exception as e:
            logger.error(f"Error getting Vortex Scans chapter images: {e}")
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
                
                # Try to extract latest chapter number from API response
                latest_chapter = "Latest"
                # Try various field names the API might use
                ch_num = post.get('latestChapter') or post.get('lastChapterNumber') or post.get('lastChapter')
                if ch_num:
                    latest_chapter = f"Ch. {ch_num}"
                else:
                    # Check if there's a chapters array with at least one chapter
                    chapters = post.get('chapters', [])
                    if chapters and len(chapters) > 0:
                        first_ch = chapters[0]
                        ch_num = first_ch.get('number') or first_ch.get('chapterNumber')
                        if ch_num:
                            latest_chapter = f"Ch. {ch_num}"
                
                results.append({
                    'title': post.get('postTitle', 'Unknown'),
                    'url': f"{self.base_url}/series/{post.get('slug', '')}#{post.get('id', '')}",
                    'cover_image': post.get('featuredImage'),
                    'latest_chapter': latest_chapter,
                    'published_at': (
                        post.get('lastChapterAddedAt')
                        or post.get('updatedAt')
                        or post.get('createdAt')
                        or "Recently"
                    ),
                    'source': 'vortexscans'
                })
            
            return results
        except Exception as e:
            logger.error(f"Error getting Vortex Scans latest updates: {e}")
            return []
