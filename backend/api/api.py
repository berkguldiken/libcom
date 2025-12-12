from ninja import NinjaAPI, Schema
from typing import List, Optional
from django.shortcuts import get_object_or_404
from .models import Manga, Source, Chapter, UserProfile
from .schemas import MangaSchema, MangaDetailSchema, SourceSchema, SourceCreateSchema, HistorySchema, HistoryCreateSchema, LibraryMangaSchema, LibraryUpdateSchema, UserSettingsSchema, UserSettingsUpdateSchema, LinkedSourceSchema, MangaLinkCreateSchema, CanonicalMangaSchema
from .services import search_remote_manga, sync_manga_details
from .scrapers import get_scraper, SCRAPERS
from django.http import StreamingHttpResponse, JsonResponse
import requests
from ninja.security import HttpBearer
from ninja.errors import AuthenticationError
from rest_framework_simplejwt.authentication import JWTAuthentication as SimpleJWTAuthentication
from django.contrib.postgres.search import SearchVector, SearchQuery, SearchRank


api = NinjaAPI()


class JWTAuth(HttpBearer):
    """
    SimpleJWT integration for Django Ninja.
    Reads the Bearer token, validates it, and sets request.user.
    """

    def authenticate(self, request, token):
        import logging
        logger = logging.getLogger(__name__)
        jwt_auth = SimpleJWTAuthentication()
        try:
            logger.warning(f"🔐 JWT Auth: Validating token for {request.path}")
            validated = jwt_auth.get_validated_token(token)
            user = jwt_auth.get_user(validated)
            logger.warning(f"✅ JWT Auth: User {user.username} (ID: {user.id}, Active: {user.is_active}, Authenticated: {user.is_authenticated})")
            request.user = user  # Ensure downstream uses authenticated user
            return user
        except Exception as exc:
            logger.warning(f"❌ JWT Auth failed: {exc}")
            raise AuthenticationError(str(exc))


jwt_auth = JWTAuth()
class OptionalJWTAuth(JWTAuth):
    """
    Allows requests without Authorization header to pass through (for anonymous users)
    while still validating and attaching the user when a token is present.
    """

    def __call__(self, request):
        if not request.headers.get(self.header):
            return "anonymous"  # truthy sentinel to bypass auth error for anon
        return super().__call__(request)


optional_jwt_auth = OptionalJWTAuth()

# --- Schemas ---
class RemoteMangaSchema(Schema):
    title: str
    url: str
    cover_image: Optional[str] = None
    external_id: str
    source: str

class ImportMangaSchema(Schema):
    source: str
    url: str
    external_id: str

class SourceChapterUpdate(Schema):
    source: str
    url: str
    latest_chapter: str
    published_at: str

class MergedLatestUpdateSchema(Schema):
    title: str
    cover_image: Optional[str] = None
    updates: List[SourceChapterUpdate]


# --- Endpoints ---

@api.get("/health")
def health_check(request):
    """Health check endpoint for keepalive pings and monitoring. Exempt from lockdown."""
    from django.utils import timezone
    return {"status": "ok", "timestamp": timezone.now().isoformat()}

class LockdownVerifySchema(Schema):
    password: str

@api.post("/lockdown/verify")
def verify_lockdown(request, payload: LockdownVerifySchema):
    from django.conf import settings
    from django.core import signing
    import secrets
    
    expected_password = getattr(settings, 'LOCKDOWN_PASSWORD', None)
    
    if not expected_password:
        return {"success": False, "error": "Lockdown password not configured"}
        
    # Secure constant-time comparison
    if secrets.compare_digest(payload.password, expected_password):
        # Generate a signed token for mobile-friendly auth
        # Frontend will store this in localStorage and send as header
        token = signing.dumps('granted', salt='lockdown')
        return {"success": True, "token": token}
    
    return {"success": False, "error": "Incorrect password"}

class AvailableSourceSchema(Schema):
    id: str
    name: str
    alias: Optional[str] = None

@api.get("/sources", response=List[AvailableSourceSchema])
def get_available_sources(request):
    """Return list of available manga sources"""
    from .scrapers import SCRAPERS, SOURCE_ALIASES
    
    # Create reverse mapping for aliases
    alias_to_source = {v: k for k, v in SOURCE_ALIASES.items()}
    
    sources = []
    for source_id in SCRAPERS.keys():
        # Create friendly name from ID
        if source_id == 'thunderscans':
            name = 'Thunder'
        else:
            name = source_id.replace('scans', ' Scans').replace('comics', ' Comics').title()
            
        alias = alias_to_source.get(source_id)
        
        sources.append({
            'id': source_id,
            'name': name,
            'alias': alias
        })
    
    return sources

@api.get("/manga", response=List[MangaSchema])
def list_mangas(request, search: str = None):
    qs = Manga.objects.all()
    if search:
        qs = qs.filter(title__icontains=search)
    return qs

@api.get("/search/remote", response=List[RemoteMangaSchema])
def search_remote(request, source: str, query: str):
    results = search_remote_manga(source, query)
    # Add source to results for schema
    for r in results:
        r['source'] = source
    return results

@api.get("/manga/search", response=List[MangaSchema])
def search_manga(request, q: str, source: str = None, limit: int = 20):
    """
    Unified search endpoint:
    1. Searches DB using PostgreSQL Full-Text Search
    2. ALWAYS queries scrapers in parallel (to find manga not yet in DB)
    3. Saves new discoveries to DB
    4. Returns combined, ranked results
    """
    from django.db.models import Q
    from django.utils import timezone
    import concurrent.futures
    
    # 1. Search Database first
    db_query = Q(title__icontains=q) | Q(author__icontains=q)
    
    qs = Manga.objects.filter(db_query)
    if source:
        qs = qs.filter(source__name=source)
    
    # Get DB results (for deduplication)
    db_results_dict = {(m.source.name, m.external_id): m for m in qs}
    
    # 2. Search all scrapers IN PARALLEL
    sources_to_search = [source] if source else list(SCRAPERS.keys())
    
    def search_source(src_name):
        """Search a single source and return results"""
        try:
            results = search_remote_manga(src_name, q)
            return (src_name, results)
        except Exception as e:
            print(f"Error searching {src_name}: {e}")
            return (src_name, [])
    
    # Execute all searches in parallel with timeout
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(sources_to_search)) as executor:
        future_map = {executor.submit(search_source, src): src for src in sources_to_search}
        
        # Wait for ALL to complete (or timeout after 10 seconds)
        done, not_done = concurrent.futures.wait(
            future_map.keys(),
            timeout=10,
            return_when=concurrent.futures.ALL_COMPLETED
        )
        
        # Process completed results
        for future in done:
            try:
                src_name, remote_results = future.result()
                
                if not remote_results:
                    continue
                
                # Get or create source
                scraper = get_scraper(src_name)
                source_obj, _ = Source.objects.get_or_create(
                    name=src_name, 
                    defaults={'base_url': scraper.base_url if scraper else 'https://example.com'}
                )
                
                for item in remote_results:
                    # Extract external_id
                    external_id = item.get('external_id')
                    if not external_id and item.get('url'):
                        external_id = item['url'].strip('/').split('/')[-1]
                        
                    if external_id:
                        # Save to DB (or update if exists)
                        manga, created = Manga.objects.update_or_create(
                            source=source_obj,
                            external_id=external_id,
                            defaults={
                                'title': item['title'],
                                'cover_image': item.get('cover_image'),
                                'url': item['url'],
                                'last_seen': timezone.now()
                            }
                        )
                        # Add to results dict (won't duplicate if already from DB)
                        db_results_dict[(src_name, external_id)] = manga
                        
            except Exception as e:
                print(f"Error processing search result: {e}")
                import traceback
                traceback.print_exc()
        
        # Log any timed out sources
        if not_done:
            timed_out = [future_map[f] for f in not_done]
            print(f"Warning: Search timed out for sources: {timed_out}")
    
    # 3. Return combined results (DB + newly discovered)
    final_results = list(db_results_dict.values())[:limit]
    return final_results

@api.get("/manga/search/stream")
def search_manga_stream(request, q: str):
    """
    SSE streaming search endpoint.
    Streams results as each source completes - no waiting for all.
    
    Returns Server-Sent Events:
    - data: {"source": "asura", "results": [...], "done": false}
    - data: {"source": null, "results": [], "done": true}
    """
    import json
    import queue
    import threading
    import concurrent.futures
    from django.http import StreamingHttpResponse
    from django.utils import timezone
    
    result_queue = queue.Queue()
    sources_to_search = list(SCRAPERS.keys())
    total_sources = len(sources_to_search)
    completed_count = [0]  # Use list to allow mutation in nested function
    
    def search_and_save(src_name):
        """Search a source and save results to DB"""
        try:
            remote_results = search_remote_manga(src_name, q)
            
            if not remote_results:
                return (src_name, [])
            
            # Get or create source
            scraper = get_scraper(src_name)
            source_obj, _ = Source.objects.get_or_create(
                name=src_name, 
                defaults={'base_url': scraper.base_url if scraper else 'https://example.com'}
            )
            
            saved_manga = []
            for item in remote_results:
                external_id = item.get('external_id')
                if not external_id and item.get('url'):
                    external_id = item['url'].strip('/').split('/')[-1]
                    
                if external_id:
                    manga, created = Manga.objects.update_or_create(
                        source=source_obj,
                        external_id=external_id,
                        defaults={
                            'title': item['title'],
                            'cover_image': item.get('cover_image'),
                            'url': item['url'],
                            'last_seen': timezone.now()
                        }
                    )
                    # Convert to dict for JSON serialization
                    saved_manga.append({
                        'id': manga.id,
                        'title': manga.title,
                        'cover_image': manga.cover_image,
                        'url': manga.url,
                        'source': {
                            'id': source_obj.id,
                            'name': source_obj.name,
                            'base_url': source_obj.base_url,
                            'is_active': source_obj.is_active
                        },
                        'source_id': source_obj.id,
                        'external_id': external_id,
                        'author': manga.author,
                        'status': manga.status
                    })
            
            return (src_name, saved_manga)
        except Exception as e:
            print(f"Error searching {src_name}: {e}")
            return (src_name, [])
    
    def search_worker(src_name):
        """Worker that searches and puts results in queue"""
        result = search_and_save(src_name)
        result_queue.put(result)
        completed_count[0] += 1
        if completed_count[0] >= total_sources:
            result_queue.put(None)  # Signal completion
    
    def event_generator():
        """Generate SSE events"""
        # Start all searches in parallel
        with concurrent.futures.ThreadPoolExecutor(max_workers=total_sources) as executor:
            for src in sources_to_search:
                executor.submit(search_worker, src)
            
            # Yield results as they come in
            while True:
                try:
                    result = result_queue.get(timeout=15)
                    if result is None:
                        # All done
                        yield f"data: {json.dumps({'source': None, 'results': [], 'done': True})}\n\n"
                        break
                    
                    src_name, manga_list = result
                    yield f"data: {json.dumps({'source': src_name, 'results': manga_list, 'done': False})}\n\n"
                    
                except queue.Empty:
                    # Timeout - send done signal
                    yield f"data: {json.dumps({'source': None, 'results': [], 'done': True})}\n\n"
                    break
    
    response = StreamingHttpResponse(
        event_generator(),
        content_type='text/event-stream'
    )
    response['Cache-Control'] = 'no-cache'
    response['X-Accel-Buffering'] = 'no'
    return response

@api.get("/manga/search-by-source", response=List[MangaSchema])
def search_manga_by_source(request, source: str, query: str):
    """
    Search specifically within a source's catalog (via DB + Scraper fallback)
    Used for cross-source linking.
    """
    return search_manga(request, q=query, source=source, limit=50)

@api.get("/manga/latest", response=List[MergedLatestUpdateSchema])
def get_latest_updates(request, source: str = None, offset: int = 0, limit: int = 20):
    from django.core.cache import cache
    
    cache_key = f"merged_latest_updates_{source}_{offset}_{limit}"
    cached_results = cache.get(cache_key)
    
    if cached_results:
        return cached_results

    raw_results = []
    sources_to_check = [source] if source else SCRAPERS.keys()
    
    # Fetch 2 pages from each scraper to improve deduplication overlap
    pages_to_fetch = 2
    
    # Parallelize scraping
    import concurrent.futures
    import time
    
    def fetch_updates_safe(src_name, page):
        """Helper to fetch updates with timeout and error handling"""
        scraper = get_scraper(src_name)
        if not scraper:
            return []
            
        try:
            # Enforce 8 second timeout per request to prevent hanging
            # Note: The scraper logic is synchronous, so we rely on the thread executor timeout
            # We wrap this in a future in the main loop
            updates = scraper.get_latest_updates(page=page)
            # Ensure source is present
            for u in updates:
                u['source'] = src_name
            return updates
        except Exception as e:
            print(f"Error fetching page {page} from {src_name}: {e}")
            return []

    # Create tasks
    tasks = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as executor:
        future_map = {}
        for src_name in sources_to_check:
            for page in range(1, pages_to_fetch + 1):
                future = executor.submit(fetch_updates_safe, src_name, page)
                future_map[future] = src_name
        
        # Wait for results with a global timeout
        # If a scraper hangs indefinitely, we don't want to wait forever
        done, not_done = concurrent.futures.wait(
            future_map.keys(), 
            timeout=10, 
            return_when=concurrent.futures.ALL_COMPLETED
        )
        
        for future in done:
            try:
                result = future.result()
                if result:
                    raw_results.extend(result)
            except Exception as e:
                print(f"Thread execution failed: {e}")
                
        if not_done:
            print(f"Warning: {len(not_done)} scraper tasks timed out and were skipped.")
    
    
    # Auto-save discovered manga to DB (Organic Catalog Building)
    from django.utils import timezone
    
    # Pre-fetch active sources to minimize DB hits
    active_sources = {s.name: s for s in Source.objects.filter(name__in=sources_to_check)}
    
    for item in raw_results:
        try:
            source_name = item['source']
            
            # Get or create source object
            if source_name not in active_sources:
                scraper = get_scraper(source_name)
                if scraper:
                     active_sources[source_name], _ = Source.objects.get_or_create(
                         name=source_name, 
                         defaults={'base_url': scraper.base_url}
                     )
            
            source_obj = active_sources.get(source_name)
            if not source_obj:
                continue

            # Get external_id
            external_id = item.get('external_id')
            if not external_id and item['url']:
                # Fallback: extract from URL
                external_id = item['url'].strip('/').split('/')[-1]
            
            if external_id:
                # Update or Create Manga
                Manga.objects.update_or_create(
                    source=source_obj,
                    external_id=external_id,
                    defaults={
                        'title': item['title'],
                        'cover_image': item.get('cover_image'),
                        'url': item['url'],
                        'last_seen': timezone.now()
                    }
                )
        except Exception as e:
            print(f"Error auto-saving {item.get('title')}: {e}")

    # Merge by title
    merged = {}
    for item in raw_results:
        # Normalize title for grouping
        norm_title = item['title'].lower().strip()
        
        if norm_title not in merged:
            merged[norm_title] = {
                'title': item['title'],
                'cover_image': item.get('cover_image'),
                'updates': []
            }
        
        # Add update info
        # Check if this specific update (source + chapter) is already added to avoid duplicates from pagination overlap
        existing = any(u['source'] == item['source'] and u['latest_chapter'] == item['latest_chapter'] for u in merged[norm_title]['updates'])
        if not existing:
            merged[norm_title]['updates'].append({
                'source': item['source'],
                'url': item['url'],
                'latest_chapter': item['latest_chapter'],
                'published_at': item['published_at']
            })
        
        # Update cover if missing
        if not merged[norm_title]['cover_image'] and item.get('cover_image'):
            merged[norm_title]['cover_image'] = item.get('cover_image')
            
    # Convert to list
    final_results = list(merged.values())
    
    # Apply offset and limit for pagination
    start = offset
    end = offset + limit
    paginated_results = final_results[start:end]
    
    # Cache for 15 minutes
    cache.set(cache_key, paginated_results, timeout=900)
    
    return paginated_results

@api.get("/manga/chapter/images", response=List[str])
def get_chapter_images_endpoint(request, source: str, url: str):
    from .services import get_chapter_images
    images = get_chapter_images(source, url)
    if not images:
        return []
    return images

@api.post("/manga/import", response=MangaDetailSchema)
def import_manga(request, payload: ImportMangaSchema):
    import logging
    import traceback
    logger = logging.getLogger(__name__)
    
    logger.info(f"Importing manga: source={payload.source}, url={payload.url}, external_id={payload.external_id}")
    
    try:
        manga = sync_manga_details(payload.source, payload.url, payload.external_id)
        if not manga:
            error_msg = f"sync_manga_details returned None for {payload.url}"
            logger.error(error_msg)
            return api.create_response(
                request, 
                {"message": "Failed to import manga", "error": "Scraper returned no data. Website might have changed or be inaccessible."}, 
                status=400
            )
        
        logger.info(f"Successfully imported manga: {manga.title} (ID: {manga.id})")
        return manga
    except Exception as e:
        logger.error(f"Exception during import: {str(e)}")
        logger.error(traceback.format_exc())
        return api.create_response(
            request, 
            {"message": "Failed to import manga", "error": str(e)}, 
            status=500
        )

@api.get("/manga/{manga_id}", response=MangaDetailSchema)
def get_manga(request, manga_id: int):
    return get_object_or_404(Manga, id=manga_id)

@api.get("/sources", response=List[SourceSchema])
def list_sources(request):
    return Source.objects.all()

@api.post("/sources", response=SourceSchema)
def create_source(request, payload: SourceCreateSchema):
    source, created = Source.objects.get_or_create(**payload.dict())
    return source

@api.post("/history", auth=jwt_auth, response={200: Schema, 401: Schema, 404: Schema})
def update_history(request, payload: HistoryCreateSchema):
    if not request.user.is_authenticated:
        return 401, {"message": "Authentication required"}

    from .models import History, Manga, Chapter
    
    manga = get_object_or_404(Manga, id=payload.manga_id)
    chapter = get_object_or_404(Chapter, id=payload.chapter_id)
    
    # Create or update history entry per user per chapter
    history, created = History.objects.update_or_create(
        user=request.user,
        manga=manga,
        chapter=chapter,
        defaults={
            'page': payload.page,
        }
    )
    return 200, {"message": "History updated"}

@api.get("/history", auth=optional_jwt_auth, response=List[HistorySchema])
def get_history(request, limit: int = 10, offset: int = 0):
    if not request.user.is_authenticated:
        return []

    from .models import History
    
    # 1. Get the latest history entry ID for each manga
    # Postgres distinct() requires the field to be the first in order_by
    latest_ids = History.objects.filter(user=request.user)\
        .order_by('manga', '-last_read_at')\
        .distinct('manga')\
        .values_list('id', flat=True)

    # 2. Fetch those specific entries, ordered by when they were last read
    qs = History.objects.filter(id__in=latest_ids)\
        .select_related('manga', 'manga__source', 'chapter')\
        .order_by('-last_read_at')[offset:offset+limit]
    return qs

@api.get("/history/manga/{manga_id}", auth=optional_jwt_auth, response=List[HistorySchema])
def get_manga_history(request, manga_id: int):
    """
    Get all read chapters for a specific manga.
    Returns all history entries (all read chapters) for the given manga.
    Used on the manga detail page to show which chapters have been read.
    """
    if not request.user.is_authenticated:
        return []

    from .models import History
    
    # Get all history entries for this manga, ordered by chapter
    qs = History.objects.filter(user=request.user, manga_id=manga_id)\
        .select_related('manga', 'manga__source', 'chapter')\
        .order_by('-last_read_at')
    return qs

@api.post("/library", auth=jwt_auth, response={200: Schema, 401: Schema, 404: Schema})
def update_library(request, payload: LibraryUpdateSchema):
    import logging
    logger = logging.getLogger(__name__)
    logger.warning(f"📚 Library Update - User: {request.user}, Authenticated: {request.user.is_authenticated if hasattr(request.user, 'is_authenticated') else 'N/A'}")
    logger.warning(f"📚 User type: {type(request.user)}, User ID: {getattr(request.user, 'id', 'N/A')}")
    
    if not request.user.is_authenticated:
        logger.warning(f"❌ User not authenticated!")
        return 401, {"message": "Authentication required"}

    from .models import LibraryManga, Manga
    
    manga = get_object_or_404(Manga, id=payload.manga_id)
    
    # Update or create library entry
    lib_entry, created = LibraryManga.objects.update_or_create(
        user=request.user,
        manga=manga,
        defaults={'status': payload.status}
    )
    logger.warning(f"✅ Library updated for user {request.user.username}")
    return 200, {"message": "Library updated"}

@api.get("/library", auth=optional_jwt_auth, response=List[LibraryMangaSchema])
def get_library(request):
    if not request.user.is_authenticated:
        return []

    from .models import LibraryManga, Chapter, History
    
    library_entries = LibraryManga.objects.filter(user=request.user).select_related('manga', 'manga__source').order_by('-created_at')
    
    result = []
    for entry in library_entries:
        # Get all chapters for this manga and sort numerically in Python
        chapters = list(Chapter.objects.filter(manga=entry.manga))
        
        # Sort chapters numerically by extracting numeric value from chapter number
        def get_numeric_value(chapter):
            try:
                # Extract leading numeric part (handles "12", "12.5", "12.5S2" etc.)
                import re
                match = re.match(r'^([0-9.]+)', chapter.number)
                if match:
                    return float(match.group(1))
                else:
                    # Non-numeric chapters sort at the end
                    return 9999.0
            except (ValueError, AttributeError):
                return 9999.0
        
        chapters.sort(key=get_numeric_value)
        total_chapters = len(chapters)
        
        # Find last read chapter from history
        last_history = History.objects.filter(
            user=request.user,
            manga=entry.manga
        ).select_related('chapter').order_by('-last_read_at').first()
        
        unread_count = None
        if last_history and total_chapters > 0:
            # Find the index of the last read chapter
            try:
                last_read_index = next(
                    i for i, ch in enumerate(chapters) 
                    if ch.id == last_history.chapter_id
                )
                # Unread = total - (index + 1)
                unread_count = total_chapters - (last_read_index + 1)
            except StopIteration:
                # Chapter not found in list, assume all unread
                unread_count = total_chapters
        elif total_chapters > 0:
            # No history, all chapters are unread
            unread_count = total_chapters
        
        # Convert to dict and add our calculated fields
        entry_dict = {
            'id': entry.id,
            'manga': entry.manga,
            'status': entry.status,
            'created_at': entry.created_at,
            'unread_chapters': unread_count,
            'total_chapters': total_chapters if total_chapters > 0 else None
        }
        result.append(entry_dict)
    
    return result

@api.get("/library/updates", auth=optional_jwt_auth)
def get_library_updates(request, limit: int = 20, refresh: bool = False):
    """
    Get new/unread chapters from library manga.
    Returns manga from user's library (status='reading') with chapters
    newer than their last read chapter.
    
    If refresh=True, scrapes fresh chapter data from sources first (bypasses cache).
    Results are cached for 30 minutes per user.
    """
    if not request.user.is_authenticated:
        return []
    
    from django.core.cache import cache
    from .models import LibraryManga, Chapter, History
    from .services import sync_manga_details
    from .scrapers import get_scraper
    import re
    import concurrent.futures
    
    # Cache key per user
    cache_key = f"library_updates_{request.user.id}"
    
    # Check cache first (unless refresh requested)
    if not refresh:
        cached_result = cache.get(cache_key)
        if cached_result is not None:
            return cached_result[:limit]
    
    # Get all library entries with 'reading' status
    library_entries = LibraryManga.objects.filter(
        user=request.user, 
        status='reading'
    ).select_related('manga', 'manga__source')
    
    # If refresh requested, scrape fresh chapters for each manga in parallel
    if refresh and library_entries.exists():
        def refresh_manga(entry):
            """Refresh a single manga's chapter list."""
            try:
                manga = entry.manga
                sync_manga_details(
                    manga.source.name,
                    manga.url,
                    manga.external_id
                )
                return True
            except Exception as e:
                print(f"Failed to refresh {entry.manga.title}: {e}")
                return False
        
        # Parallel refresh with timeout
        with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:
            futures = [executor.submit(refresh_manga, entry) for entry in library_entries]
            # Wait up to 15 seconds for all to complete
            concurrent.futures.wait(futures, timeout=15, return_when=concurrent.futures.ALL_COMPLETED)
        
        # Re-fetch library entries to get updated manga data
        library_entries = LibraryManga.objects.filter(
            user=request.user, 
            status='reading'
        ).select_related('manga', 'manga__source')
    
    def get_numeric_value(number_str):
        """Extract numeric value from chapter number string."""
        try:
            match = re.match(r'^([0-9.]+)', str(number_str))
            if match:
                return float(match.group(1))
            return 0.0
        except (ValueError, AttributeError):
            return 0.0
    
    updates = []
    for entry in library_entries:
        # Get user's latest read chapter for this manga
        last_read = History.objects.filter(
            user=request.user,
            manga=entry.manga
        ).select_related('chapter').order_by('-chapter__number_value').first()
        
        # Skip manga that have never been read - they shouldn't show in "new" section
        if not last_read:
            continue
        
        last_read_value = last_read.chapter.number_value
        
        # Count ALL unread chapters for the badge
        total_unread_count = Chapter.objects.filter(
            manga=entry.manga,
            number_value__gt=last_read_value
        ).count()
        
        if total_unread_count == 0:
            continue
        
        # Get latest 5 unread chapters for display
        unread_chapters = Chapter.objects.filter(
            manga=entry.manga,
            number_value__gt=last_read_value
        ).order_by('-number_value')[:5]
        
        updates.append({
            'manga': {
                'id': entry.manga.id,
                'title': entry.manga.title,
                'cover_image': entry.manga.cover_image,
                'url': entry.manga.url,
                'source': {
                    'id': entry.manga.source.id,
                    'name': entry.manga.source.name,
                    'base_url': entry.manga.source.base_url,
                    'is_active': entry.manga.source.is_active
                }
            },
            'unread_chapters': [
                {
                    'id': ch.id,
                    'number': ch.number,
                    'title': ch.title,
                    'url': ch.url,
                    'published_at': ch.published_at.isoformat() if ch.published_at else None
                }
                for ch in unread_chapters
            ],
            'unread_count': total_unread_count  # Use total count, not sliced count
        })
    
    # Sort by manga with most recent unread chapters first
    updates.sort(key=lambda x: x['unread_chapters'][0]['id'] if x['unread_chapters'] else 0, reverse=True)
    
    # Cache results for 30 minutes
    cache.set(cache_key, updates, timeout=1800)
    
    return updates[:limit]


@api.delete("/library/{manga_id}", auth=jwt_auth, response={200: Schema, 401: Schema, 404: Schema})
def remove_from_library(request, manga_id: int):
    if not request.user.is_authenticated:
        return 401, {"message": "Authentication required"}

    from .models import LibraryManga
    
    entry = get_object_or_404(LibraryManga, user=request.user, manga_id=manga_id)
    entry.delete()
    
    return 200, {"message": "Removed from library"}

@api.delete("/history/{history_id}", auth=jwt_auth, response={200: Schema, 401: Schema, 404: Schema})
def delete_history(request, history_id: int):
    if not request.user.is_authenticated:
        return 401, {"message": "Authentication required"}

    from .models import History
    
    entry = get_object_or_404(History, user=request.user, id=history_id)
    entry.delete()
    
    return 200, {"message": "History entry deleted"}

@api.get("/proxy/image")
def proxy_image(request, url: str, source: str = None):
    """
    Proxy image requests to bypass hotlink protection (Referer checks).
    Streams the response back to the client.
    """
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    }
    
    if source:
        scraper = get_scraper(source)
        if scraper and hasattr(scraper, 'headers'):
            headers.update(scraper.headers)
    
    try:
        # Stream the content to avoid loading large files into memory
        response = requests.get(url, headers=headers, stream=True, timeout=20)
        
        return StreamingHttpResponse(
            response.iter_content(chunk_size=8192),
            content_type=response.headers.get('Content-Type', 'image/jpeg'),
            status=response.status_code
        )
    except Exception as e:
        return api.create_response(request, {"error": str(e)}, status=500)

@api.get("/settings", auth=optional_jwt_auth, response=UserSettingsSchema)
def get_settings(request):
    from django.utils import timezone
    if not request.user.is_authenticated:
        # Return default settings for anonymous users
        return {
            "id": 0,
            # Desktop settings
            "ui_size": "medium",
            "show_background_effects": True,
            "reader_image_size": 100,
            # Mobile settings
            "mobile_ui_size": "small",
            "mobile_show_background_effects": False,
            "mobile_reader_image_size": 100,
            "updated_at": timezone.now()
        }

    from .models import UserProfile
    profile, created = UserProfile.objects.get_or_create(user=request.user)
    return profile

@api.post("/settings", auth=jwt_auth, response={200: UserSettingsSchema, 401: Schema})
def update_settings(request, payload: UserSettingsUpdateSchema):
    if not request.user.is_authenticated:
        return 401, {"message": "Authentication required"}

    from .models import UserProfile
    profile, created = UserProfile.objects.get_or_create(user=request.user)
    
    # Update only provided fields
    for field, value in payload.dict(exclude_unset=True).items():
        setattr(profile, field, value)
    
    profile.save()
    return 200, profile

# --- Cross-Source Manga Linking ---

@api.post("/manga/{manga_id}/link-source", response={200: Schema, 400: Schema, 404: Schema})
def link_manga_to_source(request, manga_id: int, payload: MangaLinkCreateSchema):
    """
    Confirm that a manga from another source is the same manga.
    Imports the target manga and creates a bidirectional link.
    Also creates or updates CanonicalManga group.
    """
    from .models import MangaCrossSourceLink, Manga, CanonicalManga
    from .services import sync_manga_details
    import re
    
    # Get the source manga
    source_manga = get_object_or_404(Manga, id=manga_id)
    
    # Extract external_id from URL (basic implementation)
    # You may need to adjust this based on URL patterns
    external_id = payload.target_url.split('/')[-1] or payload.target_url.split('/')[-2]
    
    try:
        # Import or get the target manga
        target_manga = sync_manga_details(
            source_name=payload.target_source,
            manga_url=payload.target_url,
            external_id=external_id
        )
        
        if not target_manga:
            return 400, {"error": "Failed to import target manga"}
        
        # Create bidirectional link (order doesn't matter due to search logic)
        link, created = MangaCrossSourceLink.objects.get_or_create(
            user=request.user if request.user.is_authenticated else None,
            manga_1=source_manga,
            manga_2=target_manga,
            defaults={
                'source_1': source_manga.source.name,
                'source_2': payload.target_source,
                'confirmed_by_user': True
            }
        )
        
        # Handle CanonicalManga grouping
        canonical = None
        if source_manga.canonical_manga:
            # Source manga already has a canonical group
            canonical = source_manga.canonical_manga
            # Add target manga to the same group
            target_manga.canonical_manga = canonical
            target_manga.save()
        elif target_manga.canonical_manga:
            # Target manga already has a canonical group
            canonical = target_manga.canonical_manga
            # Add source manga to the same group
            source_manga.canonical_manga = canonical
            source_manga.save()
        else:
            # Neither has a canonical group - create new one
            canonical = CanonicalManga.objects.create(
                title=source_manga.title,  # Use first manga's title as canonical
                description=source_manga.description or target_manga.description,
                cover_image=source_manga.cover_image or target_manga.cover_image
            )
            source_manga.canonical_manga = canonical
            target_manga.canonical_manga = canonical
            source_manga.save()
            target_manga.save()
        
        return 200, {
            "message": "Manga linked successfully",
            "linked_manga_id": target_manga.id,
            "canonical_id": canonical.id if canonical else None,
            "created": created
        }
        
    except Exception as e:
        return 400, {"error": str(e)}

@api.get("/manga/{manga_id}/linked-sources", response=List[LinkedSourceSchema])
def get_linked_sources(request, manga_id: int):
    """
    Get all confirmed cross-source links for a manga.
    Returns manga from other sources that are confirmed to be the same.
    """
    from .models import MangaCrossSourceLink
    from django.db.models import Q
    
    # Find all links where this manga is either manga_1 or manga_2
    # Find all links where this manga is either manga_1 or manga_2
    # Filter by user if authenticated, or global (no user) links?
    # For now, let's show user's links AND global links (if any)
    # Or just user's links?
    
    query = Q(manga_1_id=manga_id) | Q(manga_2_id=manga_id)
    if request.user.is_authenticated:
        query = query & (Q(user=request.user) | Q(user__isnull=True))
    else:
        query = query & Q(user__isnull=True)

    links = MangaCrossSourceLink.objects.filter(query).select_related('manga_1', 'manga_2', 'manga_1__source', 'manga_2__source')
    
    linked_manga = []
    for link in links:
        # Get the "other" manga (not the current one)
        other_manga = link.manga_2 if link.manga_1_id == manga_id else link.manga_1
        linked_manga.append({
            "manga_id": other_manga.id,
            "source": other_manga.source.name,
            "url": other_manga.url,
            "title": other_manga.title
        })
    
    return linked_manga

# --- Canonical Manga Grouping ---

@api.get("/canonical-manga/latest", response=List[CanonicalMangaSchema])
def get_latest_canonical_manga(request, limit: int = 50):
    """
    Get latest updated canonical manga for homepage.
    Returns grouped manga, each with all available sources.
    """
    from .models import CanonicalManga
    from django.db.models import Max
    
    # Get canonical mangas ordered by the latest update from any of their sources
    canonical_mangas = CanonicalManga.objects.prefetch_related('mangas', 'mangas__source').annotate(
        latest_update=Max('mangas__last_seen')
    ).order_by('-latest_update')[:limit]
    
    return canonical_mangas
