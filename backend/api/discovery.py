"""Shared remote discovery orchestration for search and latest updates."""

import concurrent.futures
import logging
import math
import time

from django.core.cache import cache

from .manga_identity import normalize_title
from .manga_sync import upsert_discovery_manga
from .scrapers import SCRAPERS, get_scraper
from .services import get_source_record
from .source_registry import normalize_source_name


logger = logging.getLogger(__name__)

LATEST_CACHE_VERSION = "v4"
LATEST_CACHE_TTL = 900
LATEST_EMPTY_CACHE_TTL = 60
SOURCE_PAGE_SIZE = 20
SOURCE_REQUEST_TIMEOUT = 10


def _source_keys(source=None):
    if source:
        source_key = normalize_source_name(source)
        return [source_key] if source_key in SCRAPERS else []
    return list(SCRAPERS.keys())


def _page_count(offset, limit):
    """Fetch only enough source pages for the requested result window."""
    end = max(1, offset + limit)
    return max(1, min(3, math.ceil(end / SOURCE_PAGE_SIZE)))


def _source_latest_cache_key(source_key, page):
    return f"latest_source_{LATEST_CACHE_VERSION}_{source_key}_{page}"


def _merged_latest_cache_key(source, offset, limit, pages):
    source_key = normalize_source_name(source) if source else "all"
    return f"latest_merged_{LATEST_CACHE_VERSION}_{source_key}_{offset}_{limit}_{pages}"


def _fetch_latest_page(source_key, page):
    scraper = get_scraper(source_key)
    if not scraper:
        return []

    try:
        updates = scraper.get_latest_updates(page=page) or []
    except Exception as exc:
        logger.warning(
            "Latest discovery failed source=%s page=%s error=%s",
            source_key,
            page,
            type(exc).__name__,
        )
        return []

    normalized = []
    for item in updates:
        if not item.get("title") or not item.get("url"):
            continue
        normalized.append({**item, "source": source_key})
    return normalized


def _load_latest_pages(source_keys, pages):
    raw_results = []
    missing_tasks = []

    for source_key in source_keys:
        for page in range(1, pages + 1):
            cached_page = cache.get(_source_latest_cache_key(source_key, page))
            if cached_page is None:
                missing_tasks.append((source_key, page))
            else:
                raw_results.extend(cached_page)

    if missing_tasks:
        executor = concurrent.futures.ThreadPoolExecutor(
            max_workers=min(5, len(missing_tasks))
        )
        future_map = {
            executor.submit(_fetch_latest_page, source_key, page): (source_key, page)
            for source_key, page in missing_tasks
        }
        try:
            done, not_done = concurrent.futures.wait(
                future_map,
                timeout=SOURCE_REQUEST_TIMEOUT,
                return_when=concurrent.futures.ALL_COMPLETED,
            )
            for future in done:
                source_key, page = future_map[future]
                try:
                    result = future.result()
                except Exception as exc:
                    logger.warning(
                        "Latest discovery worker failed source=%s page=%s error=%s",
                        source_key,
                        page,
                        type(exc).__name__,
                    )
                    result = []
                cache.set(
                    _source_latest_cache_key(source_key, page),
                    result,
                    timeout=LATEST_CACHE_TTL if result else LATEST_EMPTY_CACHE_TTL,
                )
                raw_results.extend(result)

            if not_done:
                logger.warning(
                    "Latest discovery timed out sources=%s",
                    [future_map[future][0] for future in not_done],
                )
                for future in not_done:
                    future.cancel()
        finally:
            # Scraper HTTP calls already have their own timeout. Do not make a
            # slow source hold the request open while the executor shuts down.
            executor.shutdown(wait=False, cancel_futures=True)

    return raw_results


def _merge_latest(raw_results):
    merged = {}
    for item in raw_results:
        title_key = normalize_title(item.get("title"))
        if not title_key:
            continue

        group = merged.setdefault(
            title_key,
            {
                "title": item["title"].strip(),
                "cover_image": item.get("cover_image"),
                "updates": [],
                "_items": [],
            },
        )

        duplicate = any(
            update["source"] == item["source"]
            and update["latest_chapter"] == item.get("latest_chapter")
            for update in group["updates"]
        )
        if duplicate:
            continue

        group["updates"].append(
            {
                "source": item["source"],
                "url": item["url"],
                "manga_id": None,
                "latest_chapter": item.get("latest_chapter") or "Updated",
                "published_at": item.get("published_at") or "Recently",
            }
        )
        group["_items"].append(item)
        if not group["cover_image"] and item.get("cover_image"):
            group["cover_image"] = item["cover_image"]

    return list(merged.values())


def _persist_discovery(items):
    """Persist only items represented in the returned result window."""
    source_records = {}
    for item in items:
        source_key = item["source"]
        try:
            source_records.setdefault(source_key, get_source_record(source_key))
            source = source_records[source_key]
            if not source:
                continue

            external_id = item.get("external_id")
            if not external_id:
                external_id = item["url"].strip("/").split("/")[-1]
            if external_id:
                manga = upsert_discovery_manga(
                    source,
                    item["title"],
                    external_id,
                    item["url"],
                    item.get("cover_image"),
                )
                item["_manga_id"] = manga.id if manga else None
        except Exception as exc:
            logger.warning(
                "Discovery persistence failed source=%s title=%s error=%s",
                source_key,
                item.get("title"),
                type(exc).__name__,
            )


def get_latest_updates(source=None, offset=0, limit=20):
    """Return merged latest updates using source-page and merged-result caches."""
    source_keys = _source_keys(source)
    if not source_keys:
        return []

    pages = _page_count(offset, limit)
    cache_key = _merged_latest_cache_key(source, offset, limit, pages)
    cached_result = cache.get(cache_key)
    if cached_result is not None:
        return cached_result

    raw_results = _load_latest_pages(source_keys, pages)
    merged = _merge_latest(raw_results)
    paginated = merged[offset:offset + limit]

    persisted_items = [item for group in paginated for item in group.pop("_items", [])]
    _persist_discovery(persisted_items)

    persisted_ids = {
        (item["source"], item["url"]): item.get("_manga_id")
        for item in persisted_items
    }
    for group in paginated:
        for update in group["updates"]:
            update["manga_id"] = persisted_ids.get((update["source"], update["url"]))

    cache.set(cache_key, paginated, timeout=LATEST_CACHE_TTL)
    return paginated


def search_source(source, query):
    """Compatibility wrapper for callers that search and persist one source."""
    source_key = normalize_source_name(source)
    if source_key not in SCRAPERS:
        return []
    return _persist_search_results(source_key, fetch_remote_results(source_key, query))


def fetch_remote_results(source, query):
    """Fetch and normalize raw search results without writing to the database."""
    source_key = normalize_source_name(source)
    if source_key not in SCRAPERS:
        return []

    try:
        scraper = get_scraper(source_key)
        remote_results = scraper.search(query) if scraper else []
    except Exception as exc:
        logger.warning(
            "Remote discovery failed source=%s error=%s",
            source_key,
            type(exc).__name__,
        )
        return []

    normalized = []
    for item in remote_results:
        if not item.get("title") or not item.get("url"):
            continue
        normalized.append({**item, "source": source_key})
    return normalized


def _persist_search_results(source_key, remote_results):
    source_record = get_source_record(source_key)
    if not source_record:
        return []

    saved = []
    for item in remote_results:
        external_id = item.get("external_id")
        if not external_id:
            external_id = item["url"].strip("/").split("/")[-1]
        if not external_id:
            continue

        try:
            manga = upsert_discovery_manga(
                source_record,
                item["title"],
                external_id,
                item["url"],
                item.get("cover_image"),
            )
        except Exception as exc:
            logger.warning(
                "Search persistence failed source=%s title=%s error=%s",
                source_key,
                item.get("title"),
                type(exc).__name__,
            )
            continue

        if not manga:
            continue
        saved.append(
            {
                "id": manga.id,
                "title": manga.title,
                "cover_image": manga.cover_image,
                "url": manga.url,
                "source": {
                    "id": source_record.id,
                    "name": source_record.name,
                    "base_url": source_record.base_url,
                    "is_active": source_record.is_active,
                },
                "source_id": source_record.id,
                "external_id": external_id,
                "author": manga.author,
                "status": manga.status,
            }
        )
    return saved


def iter_search_results(query, source=None, timeout=SOURCE_REQUEST_TIMEOUT):
    """Yield each source's persisted search results as soon as it completes."""
    source_keys = _source_keys(source)
    if not source_keys:
        return

    executor = concurrent.futures.ThreadPoolExecutor(
        max_workers=min(5, len(source_keys))
    )
    future_map = {
        executor.submit(
            lambda source_key=source_key: _persist_search_results(
                source_key,
                fetch_remote_results(source_key, query),
            )
        ): source_key
        for source_key in source_keys
    }
    pending = set(future_map)
    deadline = time.monotonic() + timeout

    try:
        while pending:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                break
            done, pending = concurrent.futures.wait(
                pending,
                timeout=remaining,
                return_when=concurrent.futures.FIRST_COMPLETED,
            )
            if not done:
                break

            for future in done:
                source_key = future_map[future]
                try:
                    yield source_key, future.result()
                except Exception as exc:
                    logger.warning(
                        "Search worker failed source=%s error=%s",
                        source_key,
                        type(exc).__name__,
                    )
                    yield source_key, []
    finally:
        if pending:
            for future in pending:
                future.cancel()
        executor.shutdown(wait=False, cancel_futures=True)


def search_mangas(query, source=None, limit=20):
    """Combine database results and remote discovery through one search path."""
    from django.db.models import Q

    from .models import Manga

    source_key = normalize_source_name(source) if source else None
    if source_key and source_key not in SCRAPERS:
        return []

    db_query = Q(title__icontains=query) | Q(author__icontains=query)
    queryset = Manga.objects.filter(db_query).select_related("source")
    if source_key:
        source_record = get_source_record(source_key)
        if source_record:
            queryset = queryset.filter(source=source_record)

    results = {
        (
            normalize_source_name(manga.source.name),
            manga.external_id,
        ): manga
        for manga in queryset
    }

    for remote_source, remote_results in iter_search_results(query, source):
        for result in remote_results:
            results[(remote_source, result["external_id"])] = result

    return list(results.values())[:limit]
