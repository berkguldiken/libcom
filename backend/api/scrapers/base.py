from abc import ABC, abstractmethod

class BaseScraper(ABC):
    def __init__(self, base_url=None):
        self.base_url = base_url

    @staticmethod
    def format_chapter_number(number):
        """
        Format chapter number to remove unnecessary decimals.
        Examples: 128.0 -> 128, 128.5 -> 128.5, 128.00 -> 128
        """
        try:
            # Convert to float first to handle string inputs
            num = float(number)
            # If it's a whole number, return as int string
            if num.is_integer():
                return str(int(num))
            # Otherwise, return as is but remove trailing zeros
            return str(num).rstrip('0').rstrip('.')
        except (ValueError, TypeError):
            # If conversion fails, return as string
            return str(number)

    @abstractmethod
    def search(self, query):
        """
        Search for mangas.
        Returns: List of dicts:
        [
            {
                'title': str,
                'url': str, # Full URL or relative path
                'cover_image': str,
                'external_id': str # Unique ID on source
            }
        ]
        """
        pass

    @abstractmethod
    def get_manga_details(self, manga_url):
        """
        Get manga details and chapters.
        Returns: dict:
        {
            'title': str,
            'description': str,
            'cover_image': str,
            'author': str,
            'status': str,
            'chapters': [
                {
                    'number': str,
                    'title': str,
                    'url': str,
                    'external_id': str,
                    'published_at': datetime (optional)
                }
            ]
        }
        """
        pass

    @abstractmethod
    def get_chapter_images(self, chapter_url):
        """
        Get images for a chapter.
        Returns: List of image URLs (str)
        """
        pass

    @abstractmethod
    def get_latest_updates(self):
        """
        Get latest updated mangas.
        Returns: List of dicts:
        [
            {
                'title': str,
                'url': str,
                'cover_image': str,
                'latest_chapter': str,
                'published_at': str,
                'source': str
            }
        ]
        """
        pass
