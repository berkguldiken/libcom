import requests
from bs4 import BeautifulSoup
from urllib.parse import urljoin
import logging

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

class ComicScraper:
    def __init__(self):
        self.sources = {
            "asura": {
                "base_url": "https://asuracomic.net/",
                "search_url": "https://asuracomic.net/series?name={query}",
                "selectors": {
                    "search_results": "div.w-full.block.sm\\:block.hover\\:cursor-pointer.group",
                    "search_title": "span.block.text-\\[13\\.3px\\].font-bold",
                    "search_link": "a",
                    "search_img": "img",
                    "chapter_list": "div.pl-4.py-2.border.rounded-md.group.w-full",
                    "chapter_link": "a",
                    "chapter_title": "h3.text-sm.text-white.font-medium",
                    "chapter_date": "h3.text-xs.text-\\[\\#A2A2A2\\]"
                }
            },
            "flame": {
                "base_url": "https://flamecomics.xyz/",
                "search_url": "https://flamecomics.xyz/browse?q={query}",
                "selectors": {
                    "search_results": "div[class*='DescSeriesCard_cardContainer']",
                    "search_title": "a[class*='DescSeriesCard_title']",
                    "search_link": "a[class*='DescSeriesCard_imageLink']",
                    "search_img": "img",
                    "chapter_list": "a[class*='ChapterCard_chapterWrapper']",
                    "chapter_link": "self", # Special case, the element itself is the link
                    "chapter_title": "p[data-size='md']",
                    "chapter_date": "p[data-size='xs']"
                }
            }
        }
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

    def search(self, query, source="asura"):
        if source not in self.sources:
            logger.error(f"Unknown source: {source}")
            return []

        config = self.sources[source]
        url = config["search_url"].format(query=query)
        soup = self._get_soup(url)
        
        if not soup:
            return []

        results = []
        items = soup.select(config["selectors"]["search_results"])
        
        for item in items:
            try:
                title_el = item.select_one(config["selectors"]["search_title"])
                link_el = item.select_one(config["selectors"]["search_link"])
                img_el = item.select_one(config["selectors"]["search_img"])

                if title_el and link_el:
                    title = title_el.text.strip()
                    link = urljoin(config["base_url"], link_el["href"])
                    img = img_el["src"] if img_el else None
                    
                    results.append({
                        "title": title,
                        "link": link,
                        "image": img,
                        "source": source
                    })
            except Exception as e:
                logger.warning(f"Error parsing search result item: {e}")
                continue
                
        return results

    def get_chapters(self, series_url, source="asura"):
        if source not in self.sources:
            logger.error(f"Unknown source: {source}")
            return []

        config = self.sources[source]
        soup = self._get_soup(series_url)
        
        if not soup:
            return []

        chapters = []
        items = soup.select(config["selectors"]["chapter_list"])
        
        for item in items:
            try:
                if config["selectors"]["chapter_link"] == "self":
                    link_el = item
                else:
                    link_el = item.select_one(config["selectors"]["chapter_link"])
                
                title_el = item.select_one(config["selectors"]["chapter_title"])
                date_el = item.select_one(config["selectors"]["chapter_date"])

                if link_el and title_el:
                    title = title_el.text.strip()
                    link = urljoin(config["base_url"], link_el["href"])
                    date = date_el.text.strip() if date_el else None
                    
                    chapters.append({
                        "title": title,
                        "link": link,
                        "date": date,
                        "source": source
                    })
            except Exception as e:
                logger.warning(f"Error parsing chapter item: {e}")
                continue
        
        return chapters

if __name__ == "__main__":
    # Simple test
    scraper = ComicScraper()
    
    print("Testing Asura Search:")
    results = scraper.search("estate", source="asura")
    for r in results[:3]:
        print(r)
        
    if results:
        print("\nTesting Asura Chapters:")
        chapters = scraper.get_chapters(results[0]["link"], source="asura")
        for c in chapters[:3]:
            print(c)

    print("\nTesting Flame Search:")
    results = scraper.search("omniscient", source="flame")
    for r in results[:3]:
        print(r)

    if results:
        print("\nTesting Flame Chapters:")
        chapters = scraper.get_chapters(results[0]["link"], source="flame")
        for c in chapters[:3]:
            print(c)
