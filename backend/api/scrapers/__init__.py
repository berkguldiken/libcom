from api.source_registry import (
    SOURCE_ALIASES,
    SOURCE_DEFINITIONS,
    get_scraper_class,
    normalize_source_name,
)


SCRAPERS = {
    source_key: get_scraper_class(source_key)
    for source_key, definition in SOURCE_DEFINITIONS.items()
    if definition.get("is_active", True)
}

def get_scraper(source_name):
    actual_name = normalize_source_name(source_name)
    
    scraper_class = SCRAPERS.get(actual_name)
    if scraper_class:
        return scraper_class()
    return None
