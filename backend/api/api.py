from ninja import NinjaAPI, Schema
from typing import List, Optional
from django.shortcuts import get_object_or_404
from .models import Manga, Source, Chapter, UserProfile
from .schemas import MangaSchema, MangaDetailSchema, SourceSchema, SourceCreateSchema, HistorySchema, HistoryCreateSchema, LibraryMangaSchema, LibraryUpdateSchema, UserSettingsSchema, UserSettingsUpdateSchema, LinkedSourceSchema, MangaLinkCreateSchema, CanonicalMangaSchema, VerdictUpsertSchema, ProfileIdentityUpdateSchema, ProfileImportPayloadSchema
from .manga_sync import refresh_existing_manga, sync_manga_details
from .discovery import (
    fetch_remote_results,
    get_latest_updates as discover_latest_updates,
    iter_search_results,
    search_mangas,
)
from .image_proxy import MAX_IMAGE_BYTES, fetch_image, is_allowed_image_url
from .scrapers import get_scraper
from django.http import StreamingHttpResponse, JsonResponse
import logging
from ninja.security import HttpBearer
from ninja.errors import AuthenticationError
from rest_framework_simplejwt.authentication import JWTAuthentication as SimpleJWTAuthentication
from django.contrib.postgres.search import SearchVector, SearchQuery, SearchRank


api = NinjaAPI()
logger = logging.getLogger(__name__)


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
    manga_id: Optional[int] = None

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
    from .source_registry import SOURCE_ALIASES, SOURCE_DEFINITIONS
    
    # Create reverse mapping for aliases
    alias_to_source = {v: k for k, v in SOURCE_ALIASES.items()}
    
    sources = []
    for source_id, definition in SOURCE_DEFINITIONS.items():
        if not definition.get('is_active', True):
            continue
        name = definition.get('name', source_id)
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
    return fetch_remote_results(source, query)

@api.get("/manga/search", response=List[MangaSchema])
def search_manga(request, q: str, source: str = None, limit: int = 20):
    """
    Unified search endpoint:
    1. Searches DB using PostgreSQL Full-Text Search
    2. ALWAYS queries scrapers in parallel (to find manga not yet in DB)
    3. Saves new discoveries to DB
    4. Returns combined, ranked results
    """
    return search_mangas(q, source=source, limit=limit)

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
    def event_generator():
        """Generate one event per completed source, then a final done event."""
        for src_name, manga_list in iter_search_results(q):
            yield f"data: {json.dumps({'source': src_name, 'results': manga_list, 'done': False})}\n\n"
        yield f"data: {json.dumps({'source': None, 'results': [], 'done': True})}\n\n"
    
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
    return discover_latest_updates(source=source, offset=offset, limit=limit)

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

@api.post("/manga/{manga_id}/refresh", response=MangaDetailSchema)
def refresh_manga(request, manga_id: int):
    """Refresh and repair an existing manga while preserving its local ID."""
    manga = get_object_or_404(Manga.objects.select_related('source'), id=manga_id)
    refreshed = refresh_existing_manga(manga)
    if refreshed is None:
        return api.create_response(
            request,
            {
                "message": "Failed to refresh manga",
                "error": "The stored source URL is no longer valid and no current source match was found.",
            },
            status=503,
        )
    return refreshed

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
    from django.core.cache import cache
    cache.delete(f"library_updates_v3_{request.user.id}")
    return 200, {"message": "History updated"}

@api.get("/history", auth=optional_jwt_auth, response=List[HistorySchema])
def get_history(request, limit: int = 10, offset: int = 0):
    if not request.user.is_authenticated:
        return []

    from .reading_services import get_history as build_history
    return build_history(request.user, limit=limit, offset=offset)

@api.get("/history/manga/{manga_id}", auth=optional_jwt_auth, response=List[HistorySchema])
def get_manga_history(request, manga_id: int):
    """
    Get all read chapters for a specific manga.
    Returns all history entries (all read chapters) for the given manga.
    Used on the manga detail page to show which chapters have been read.
    """
    if not request.user.is_authenticated:
        return []

    from .reading_services import get_manga_history as build_manga_history
    return build_manga_history(request.user, manga_id)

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
    from django.core.cache import cache
    cache.delete(f"library_updates_v3_{request.user.id}")
    logger.warning(f"✅ Library updated for user {request.user.username}")
    return 200, {"message": "Library updated"}

@api.get("/library", auth=optional_jwt_auth, response=List[LibraryMangaSchema])
def get_library(request):
    if not request.user.is_authenticated:
        return []

    from .reading_services import get_library
    return get_library(request.user)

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
    from .reading_services import (
        get_library_updates as build_library_updates,
        refresh_library,
    )
    
    # Cache key per user
    cache_key = f"library_updates_v3_{request.user.id}"
    
    # Check cache first (unless refresh requested)
    if not refresh:
        cached_result = cache.get(cache_key)
        if cached_result is not None:
            return cached_result[:limit]
    
    # Get all library entries with 'reading' status
    # Refresh on demand, and also on a cache miss so newly deployed source
    # repairs can populate the first result instead of returning stale rows.
    if refresh or cached_result is None:
        refresh_library(request.user)
    
    updates = build_library_updates(request.user)
    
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
    from django.core.cache import cache
    cache.delete(f"library_updates_v3_{request.user.id}")
    
    return 200, {"message": "Removed from library"}

@api.delete("/history/{history_id}", auth=jwt_auth, response={200: Schema, 401: Schema, 404: Schema})
def delete_history(request, history_id: int):
    if not request.user.is_authenticated:
        return 401, {"message": "Authentication required"}

    from .models import History
    
    entry = get_object_or_404(History, user=request.user, id=history_id)
    entry.delete()
    from django.core.cache import cache
    cache.delete(f"library_updates_v3_{request.user.id}")
    
    return 200, {"message": "History entry deleted"}

@api.get("/proxy/image")
def proxy_image(request, url: str, source: str = None, manga_id: int = None):
    """
    Proxy image requests to bypass hotlink protection (Referer checks).
    Streams the response back to the client.
    """
    from django.core.cache import cache

    repaired_cover_key = f"manga_cover_repair_v1_{manga_id}" if manga_id else None
    cached_cover = cache.get(repaired_cover_key) if repaired_cover_key else None
    if cached_cover and cached_cover != url:
        url = cached_cover

    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    }
    
    if source:
        scraper = get_scraper(source)
        if scraper and hasattr(scraper, 'headers'):
            headers.update(scraper.headers)
    
    def stream_response(response):
        def content_iterator():
            total = 0
            try:
                for chunk in response.iter_content(chunk_size=8192):
                    total += len(chunk)
                    if total > MAX_IMAGE_BYTES:
                        break
                    yield chunk
            finally:
                response.close()

        return StreamingHttpResponse(
            content_iterator(),
            content_type=response.headers.get('Content-Type'),
            status=200,
        )

    response = None
    upstream_status = 502
    if is_allowed_image_url(url, source):
        response = fetch_image(url, headers, source)
        if response is not None:
            return stream_response(response)

    # Persisted covers can point to a retired source host. Use the manga ID to
    # repair that row once, then serve its current cover from the same proxy.
    if manga_id:
        try:
            manga = get_object_or_404(Manga.objects.select_related('source'), id=manga_id)
            refreshed = refresh_existing_manga(manga)
            if (
                refreshed
                and refreshed.cover_image
                and refreshed.cover_image != url
                and is_allowed_image_url(refreshed.cover_image, refreshed.source.name)
            ):
                refreshed_scraper = get_scraper(refreshed.source.name)
                refreshed_headers = dict(headers)
                if refreshed_scraper and hasattr(refreshed_scraper, 'headers'):
                    refreshed_headers.update(refreshed_scraper.headers)
                refreshed_response = fetch_image(
                    refreshed.cover_image, refreshed_headers, refreshed.source.name
                )
                if refreshed_response is not None:
                    if repaired_cover_key:
                        cache.set(repaired_cover_key, refreshed.cover_image, timeout=3600)
                    return stream_response(refreshed_response)
        except Exception as exc:
            logger.warning("Could not repair manga cover %s: %s", manga_id, exc)

    return api.create_response(
        request,
        {"error": "Image source is unavailable"},
        status=upstream_status,
    )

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


# --- Circle Verdicts & User Profile ---

@api.get("/verdicts", auth=optional_jwt_auth)
def list_all_verdicts(request):
    from .verdict_services import get_all_verdict_buckets
    return get_all_verdict_buckets(current_user=request.user)


@api.get("/manga/{manga_id}/verdicts", auth=optional_jwt_auth)
def list_manga_verdicts(request, manga_id: int):
    from .verdict_services import get_manga_verdicts
    manga = get_object_or_404(Manga, id=manga_id)
    return get_manga_verdicts(manga, current_user=request.user)


@api.put("/manga/{manga_id}/verdicts/me", auth=jwt_auth, response={200: dict, 400: dict, 401: dict})
def upsert_my_manga_verdict(request, manga_id: int, payload: VerdictUpsertSchema):
    if not request.user.is_authenticated:
        return 401, {"error": "Authentication required"}
    from .verdict_services import upsert_manga_note
    manga = get_object_or_404(Manga, id=manga_id)
    try:
        note = upsert_manga_note(
            user=request.user,
            manga=manga,
            verdict=payload.verdict,
            body=payload.body,
            score=payload.score,
            share_progress=payload.share_progress,
            is_spoiler=payload.is_spoiler,
        )
        return 200, note
    except ValueError as exc:
        return 400, {"error": str(exc)}


@api.delete("/manga/{manga_id}/verdicts/me", auth=jwt_auth, response={200: dict, 401: dict})
def delete_my_manga_verdict(request, manga_id: int):
    if not request.user.is_authenticated:
        return 401, {"error": "Authentication required"}
    from .verdict_services import delete_manga_note
    manga = get_object_or_404(Manga, id=manga_id)
    deleted = delete_manga_note(request.user, manga)
    return 200, {"deleted": deleted}


@api.get("/profile/overview", auth=jwt_auth, response={200: dict, 401: dict})
def profile_overview(request):
    if not request.user.is_authenticated:
        return 401, {"error": "Authentication required"}
    from .verdict_services import get_profile_overview
    return 200, get_profile_overview(request.user)


@api.post("/profile/identity", auth=jwt_auth, response={200: dict, 401: dict})
def profile_update_identity(request, payload: ProfileIdentityUpdateSchema):
    if not request.user.is_authenticated:
        return 401, {"error": "Authentication required"}
    from .verdict_services import update_profile_identity
    return 200, update_profile_identity(
        user=request.user,
        display_name=payload.display_name,
        avatar_color=payload.avatar_color,
        default_share_progress=payload.default_share_progress,
    )


@api.get("/profile/verdicts", auth=jwt_auth, response={200: list, 401: dict})
def profile_verdicts(request):
    if not request.user.is_authenticated:
        return 401, {"error": "Authentication required"}
    from .verdict_services import get_user_verdicts
    return 200, get_user_verdicts(request.user)


@api.get("/profile/export", auth=jwt_auth, response={200: dict, 401: dict})
def profile_export(request):
    if not request.user.is_authenticated:
        return 401, {"error": "Authentication required"}
    from .verdict_services import export_user_data
    return 200, export_user_data(request.user)


@api.post("/profile/import", auth=jwt_auth, response={200: dict, 401: dict})
def profile_import(request, payload: ProfileImportPayloadSchema):
    if not request.user.is_authenticated:
        return 401, {"error": "Authentication required"}
    from .verdict_services import import_user_data
    return 200, import_user_data(
        request.user,
        [item.dict() for item in payload.items],
        history_items=[h.dict() for h in payload.history],
        profile_data=payload.profile.dict() if payload.profile else None,
        cross_source_links=[lk.dict() for lk in payload.cross_source_links],
    )
