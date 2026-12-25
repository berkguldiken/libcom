"""Single owner for Circle Verdicts, Profile Overview, and Library Import/Export."""

from collections import Counter
from decimal import Decimal, InvalidOperation

from django.db.models import Count, Q
from django.utils import timezone

from .manga_identity import normalize_title
from .manga_sync import upsert_discovery_manga
from .models import (
    Chapter,
    History,
    LibraryManga,
    Manga,
    MangaCrossSourceLink,
    MangaNote,
    UserProfile,
)
from .services import get_source_record
from .source_registry import normalize_source_name


VALID_VERDICTS = {
    MangaNote.PEAK,
    MangaNote.GOOD,
    MangaNote.MID,
    MangaNote.SKIP,
}

VALID_LIBRARY_STATUSES = {
    LibraryManga.READING,
    LibraryManga.COMPLETED,
    LibraryManga.ON_HOLD,
    LibraryManga.DROPPED,
    LibraryManga.PLAN_TO_READ,
}

LIBRARY_STATUS_LABELS = dict(LibraryManga.STATUS_CHOICES)

AVATAR_PALETTE = [
    "#e63946",
    "#a855f7",
    "#3ab8c8",
    "#22c55e",
    "#eab308",
    "#fb7185",
    "#6366f1",
]


def validate_half_point_score(raw_score):
    """Validate optional score in 0.5..10.0 range at 0.5 increments."""
    if raw_score is None or raw_score == "":
        return None
    try:
        dec = Decimal(str(raw_score)).quantize(Decimal("0.1"))
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError("Score must be a number between 0.5 and 10.0") from exc

    if dec < Decimal("0.5") or dec > Decimal("10.0"):
        raise ValueError("Score must be between 0.5 and 10.0")
    # Ensure exact 0.5 step
    if (dec * 2) != int(dec * 2):
        raise ValueError("Score must be in 0.5 increments (e.g. 6.5, 8.0)")
    return dec


def get_author_display(user, profile=None):
    """Return privacy-safe display name, initial, and avatar color (never email)."""
    if profile is None:
        profile = getattr(user, "profile", None)
    raw_name = (
        (profile.display_name.strip() if profile and profile.display_name else "")
        or (user.first_name.strip() if user.first_name else "")
        or user.username
        or "Reader"
    )
    color = (
        profile.avatar_color.strip()
        if profile and profile.avatar_color
        else AVATAR_PALETTE[user.id % len(AVATAR_PALETTE)]
    )
    initial = raw_name[0].upper() if raw_name else "R"
    return raw_name, initial, color


def get_related_manga_ids(manga):
    """Return IDs of this manga and all confirmed cross-source siblings."""
    ids = {manga.id}
    if manga.canonical_manga_id:
        ids.update(
            Manga.objects.filter(
                canonical_manga_id=manga.canonical_manga_id
            ).values_list("id", flat=True)
        )

    links = MangaCrossSourceLink.objects.filter(
        Q(manga_1_id__in=ids) | Q(manga_2_id__in=ids),
        rejected_by_user=False,
    ).values_list("manga_1_id", "manga_2_id")
    for m1, m2 in links:
        ids.add(m1)
        ids.add(m2)
    return ids


def build_progress_snapshot(user, manga_ids):
    """Build opt-in progress label (e.g. 'Ch. 84 · Reading') for a user."""
    parts = []
    latest_hist = (
        History.objects.filter(user=user, manga_id__in=manga_ids)
        .select_related("chapter")
        .order_by("-last_read_at")
        .first()
    )
    if latest_hist and latest_hist.chapter:
        parts.append(f"Ch. {latest_hist.chapter.number}")

    lib = (
        LibraryManga.objects.filter(user=user, manga_id__in=manga_ids)
        .order_by("-created_at")
        .first()
    )
    if lib and lib.status:
        parts.append(LIBRARY_STATUS_LABELS.get(lib.status, lib.status))

    return " · ".join(parts)


def serialize_note(note, current_user=None):
    profile = getattr(note.user, "profile", None)
    name, initial, avatar_bg = get_author_display(note.user, profile)
    return {
        "id": note.id,
        "manga_id": note.manga_id,
        "user_id": note.user_id,
        "user": name,
        "initial": initial,
        "avatar_bg": avatar_bg,
        "is_mine": bool(
            current_user and current_user.is_authenticated and current_user.id == note.user_id
        ),
        "verdict": note.verdict,
        "score": float(note.score) if note.score is not None else None,
        "body": note.body,
        "share_progress": bool(note.share_progress),
        "progress_label": note.progress_label if note.share_progress else "",
        "is_spoiler": bool(note.is_spoiler),
        "updated_at": note.updated_at.isoformat(),
    }


def upsert_manga_note(
    user,
    manga,
    verdict,
    body,
    score=None,
    share_progress=False,
    is_spoiler=False,
):
    if verdict not in VALID_VERDICTS:
        raise ValueError("Invalid verdict value")
    clean_body = (body or "").strip()
    if not clean_body:
        raise ValueError("Note body cannot be empty")
    valid_score = validate_half_point_score(score)

    related_ids = get_related_manga_ids(manga)
    progress_label = build_progress_snapshot(user, related_ids) if share_progress else ""

    # If user already has a note on a cross-source sibling of this manga, update that row
    # to maintain strictly 1 editable verdict per user per series.
    existing = (
        MangaNote.objects.filter(user=user, manga_id__in=related_ids)
        .select_related("user", "user__profile")
        .first()
    )
    if existing:
        existing.verdict = verdict
        existing.score = valid_score
        existing.body = clean_body
        existing.share_progress = bool(share_progress)
        existing.progress_label = progress_label
        existing.is_spoiler = bool(is_spoiler)
        existing.save()
        return serialize_note(existing, current_user=user)

    note = MangaNote.objects.create(
        user=user,
        manga=manga,
        verdict=verdict,
        score=valid_score,
        body=clean_body,
        share_progress=bool(share_progress),
        progress_label=progress_label,
        is_spoiler=bool(is_spoiler),
    )
    return serialize_note(note, current_user=user)


def delete_manga_note(user, manga):
    related_ids = get_related_manga_ids(manga)
    deleted_count, _ = MangaNote.objects.filter(
        user=user, manga_id__in=related_ids
    ).delete()
    return deleted_count > 0


def get_manga_verdicts(manga, current_user=None):
    related_ids = get_related_manga_ids(manga)
    notes = (
        MangaNote.objects.filter(manga_id__in=related_ids)
        .select_related("user", "user__profile")
        .order_by("-updated_at")
    )
    return [serialize_note(n, current_user=current_user) for n in notes]


def get_all_verdict_buckets(current_user=None):
    """
    Return all manga that have Circle Verdicts, grouped by canonical_manga / normalized title
    so Recommended tab and card badges work seamlessly across linked sources.
    """
    notes = (
        MangaNote.objects.select_related(
            "user",
            "user__profile",
            "manga",
            "manga__source",
        )
        .order_by("-updated_at")
    )

    # Pre-fetch cross-source sibling IDs for all referenced mangas
    referenced_ids = {n.manga_id for n in notes}
    sibling_map = {mid: {mid} for mid in referenced_ids}

    if referenced_ids:
        links = MangaCrossSourceLink.objects.filter(
            Q(manga_1_id__in=referenced_ids) | Q(manga_2_id__in=referenced_ids),
            rejected_by_user=False,
        ).values_list("manga_1_id", "manga_2_id")
        for m1, m2 in links:
            if m1 in sibling_map:
                sibling_map[m1].add(m2)
            if m2 in sibling_map:
                sibling_map[m2].add(m1)

    buckets = {}
    for note in notes:
        manga = note.manga
        if manga.canonical_manga_id:
            group_key = f"canonical:{manga.canonical_manga_id}"
        else:
            norm = normalize_title(manga.title)
            group_key = f"title:{norm}" if norm else f"id:{manga.id}"

        bucket = buckets.get(group_key)
        if not bucket:
            related_ids = set(sibling_map.get(manga.id, {manga.id}))
            if manga.canonical_manga_id:
                related_ids.update(
                    Manga.objects.filter(
                        canonical_manga_id=manga.canonical_manga_id
                    ).values_list("id", flat=True)
                )
            bucket = {
                "key": group_key,
                "related_manga_ids": related_ids,
                "meta": {
                    "manga_id": manga.id,
                    "title": manga.title,
                    "cover_image": manga.cover_image,
                    "source": manga.source.name,
                    "url": manga.url,
                },
                "notes": [],
            }
            buckets[group_key] = bucket
        else:
            bucket["related_manga_ids"].update(sibling_map.get(manga.id, {manga.id}))

        bucket["notes"].append(serialize_note(note, current_user=current_user))

    result = []
    for bucket in buckets.values():
        result.append(
            {
                "key": bucket["key"],
                "related_manga_ids": sorted(bucket["related_manga_ids"]),
                "meta": bucket["meta"],
                "notes": bucket["notes"],
            }
        )
    return result


def get_user_verdicts(user):
    notes = (
        MangaNote.objects.filter(user=user)
        .select_related("user", "user__profile", "manga", "manga__source")
        .order_by("-updated_at")
    )
    items = []
    for note in notes:
        manga = note.manga
        items.append(
            {
                "meta": {
                    "manga_id": manga.id,
                    "title": manga.title,
                    "cover_image": manga.cover_image,
                    "source": manga.source.name,
                    "url": manga.url,
                },
                "note": serialize_note(note, current_user=user),
            }
        )
    return items


def get_profile_overview(user):
    profile, _ = UserProfile.objects.get_or_create(user=user)
    display_name, initial, avatar_color = get_author_display(user, profile)

    # Library breakdown by status
    status_counts = {
        LibraryManga.READING: 0,
        LibraryManga.PLAN_TO_READ: 0,
        LibraryManga.COMPLETED: 0,
        LibraryManga.ON_HOLD: 0,
        LibraryManga.DROPPED: 0,
    }
    lib_rows = (
        LibraryManga.objects.filter(user=user)
        .values("status")
        .annotate(cnt=Count("id"))
    )
    for row in lib_rows:
        st = row["status"]
        if st in status_counts:
            status_counts[st] = row["cnt"]
    total_library = sum(status_counts.values())

    # Chapters read & unique series read
    total_chapters_read = History.objects.filter(user=user).count()
    unique_series_read = (
        History.objects.filter(user=user).values("manga_id").distinct().count()
    )

    # Verdicts breakdown
    verdict_counts = {
        MangaNote.PEAK: 0,
        MangaNote.GOOD: 0,
        MangaNote.MID: 0,
        MangaNote.SKIP: 0,
    }
    note_rows = (
        MangaNote.objects.filter(user=user)
        .values("verdict")
        .annotate(cnt=Count("id"))
    )
    for row in note_rows:
        v = row["verdict"]
        if v in verdict_counts:
            verdict_counts[v] = row["cnt"]
    total_verdicts = sum(verdict_counts.values())

    # Most-used source across history + library
    source_counter = Counter()
    for src_name in History.objects.filter(user=user).values_list(
        "manga__source__name", flat=True
    ):
        if src_name:
            source_counter[src_name] += 1
    for src_name in LibraryManga.objects.filter(user=user).values_list(
        "manga__source__name", flat=True
    ):
        if src_name:
            source_counter[src_name] += 1

    favorite_source = source_counter.most_common(1)[0][0] if source_counter else None

    return {
        "display_name": display_name,
        "custom_display_name": profile.display_name or "",
        "initial": initial,
        "avatar_color": avatar_color,
        "default_share_progress": bool(profile.default_share_progress),
        "username": user.username,
        "email": user.email or "",
        "stats": {
            "total_library": total_library,
            "library_by_status": status_counts,
            "total_chapters_read": total_chapters_read,
            "unique_series_read": unique_series_read,
            "total_verdicts": total_verdicts,
            "verdicts_by_kind": verdict_counts,
            "favorite_source": favorite_source,
        },
    }


def update_profile_identity(user, display_name=None, avatar_color=None, default_share_progress=None):
    profile, _ = UserProfile.objects.get_or_create(user=user)
    if display_name is not None:
        profile.display_name = display_name.strip()[:60]
    if avatar_color is not None:
        clean_color = avatar_color.strip()
        if clean_color.startswith("#") and len(clean_color) in (4, 7):
            profile.avatar_color = clean_color
    if default_share_progress is not None:
        profile.default_share_progress = bool(default_share_progress)
    profile.save()
    return get_profile_overview(user)


def _resolve_or_upsert_manga(manga_id=None, source=None, url=None, title=None, external_id=None, cover_image=None):
    """Resolve an existing local Manga first (preserving Manga.id), or upsert by source+url."""
    manga = None
    if manga_id:
        manga = Manga.objects.filter(id=manga_id).select_related("source").first()
    if manga is None and source and url:
        src_key = normalize_source_name(source)
        source_record = get_source_record(src_key)
        if source_record:
            ext_id = external_id or url.rstrip("/").split("/")[-1]
            if ext_id:
                manga = Manga.objects.filter(
                    source=source_record, external_id=ext_id
                ).select_related("source").first()
                if manga is None and title:
                    manga = upsert_discovery_manga(
                        source_record,
                        title,
                        ext_id,
                        url,
                        cover_image,
                    )
    return manga


def export_user_data(user):
    profile, _ = UserProfile.objects.get_or_create(user=user)
    profile_info = get_profile_overview(user)

    library_items = []
    for entry in (
        LibraryManga.objects.filter(user=user)
        .select_related("manga", "manga__source")
        .order_by("-created_at")
    ):
        library_items.append(
            {
                "manga_id": entry.manga_id,
                "title": entry.manga.title,
                "status": entry.status,
                "source": entry.manga.source.name,
                "url": entry.manga.url,
                "external_id": entry.manga.external_id,
                "cover_image": entry.manga.cover_image,
                "added_at": entry.created_at.isoformat(),
            }
        )

    # Full unlimited read-chapter history (zero cap!)
    history_items = []
    for entry in (
        History.objects.filter(user=user)
        .select_related("manga", "manga__source", "chapter")
        .order_by("-last_read_at")
    ):
        history_items.append(
            {
                "manga_id": entry.manga_id,
                "title": entry.manga.title,
                "source": entry.manga.source.name,
                "url": entry.manga.url,
                "external_id": entry.manga.external_id,
                "cover_image": entry.manga.cover_image,
                "chapter_id": entry.chapter_id,
                "chapter_number": entry.chapter.number,
                "chapter_number_value": entry.chapter.number_value,
                "chapter_title": entry.chapter.title,
                "chapter_external_id": entry.chapter.external_id,
                "chapter_url": entry.chapter.url,
                "page": entry.page,
                "total_pages": entry.total_pages,
                "last_read_at": entry.last_read_at.isoformat(),
            }
        )

    verdict_items = []
    for note in (
        MangaNote.objects.filter(user=user)
        .select_related("manga", "manga__source")
        .order_by("-updated_at")
    ):
        verdict_items.append(
            {
                "manga_id": note.manga_id,
                "title": note.manga.title,
                "source": note.manga.source.name,
                "url": note.manga.url,
                "external_id": note.manga.external_id,
                "cover_image": note.manga.cover_image,
                "verdict": note.verdict,
                "score": float(note.score) if note.score is not None else None,
                "body": note.body,
                "share_progress": bool(note.share_progress),
                "is_spoiler": bool(note.is_spoiler),
                "updated_at": note.updated_at.isoformat(),
            }
        )

    link_items = []
    for link in (
        MangaCrossSourceLink.objects.filter(user=user, rejected_by_user=False)
        .select_related("manga_1", "manga_2", "manga_1__source", "manga_2__source")
        .order_by("-created_at")
    ):
        link_items.append(
            {
                "manga_1_id": link.manga_1_id,
                "title_1": link.manga_1.title,
                "source_1": link.manga_1.source.name,
                "url_1": link.manga_1.url,
                "external_id_1": link.manga_1.external_id,
                "manga_2_id": link.manga_2_id,
                "title_2": link.manga_2.title,
                "source_2": link.manga_2.source.name,
                "url_2": link.manga_2.url,
                "external_id_2": link.manga_2.external_id,
            }
        )

    return {
        "format": "libcom-backup-v2",
        "exported_at": timezone.now().isoformat(),
        "profile": {
            "display_name": profile_info["custom_display_name"] or profile_info["display_name"],
            "avatar_color": profile_info["avatar_color"],
            "default_share_progress": profile_info["default_share_progress"],
            "ui_size": profile.ui_size,
            "show_background_effects": profile.show_background_effects,
            "reader_image_size": profile.reader_image_size,
            "mobile_ui_size": profile.mobile_ui_size,
            "mobile_show_background_effects": profile.mobile_show_background_effects,
            "mobile_reader_image_size": profile.mobile_reader_image_size,
        },
        "library": library_items,
        "verdicts": verdict_items,
        "history": history_items,
        "cross_source_links": link_items,
    }


def import_user_data(
    user,
    items,
    history_items=None,
    profile_data=None,
    cross_source_links=None,
):
    """
    Safely restore library, verdicts, read-chapter history, cross-source links,
    and profile settings without deleting any existing user rows or replacing Manga IDs.
    """
    imported_library = 0
    imported_verdicts = 0
    imported_history = 0
    imported_links = 0
    profile_restored = False
    skipped = 0

    if profile_data and isinstance(profile_data, dict):
        profile, _ = UserProfile.objects.get_or_create(user=user)
        if profile_data.get("display_name") is not None:
            profile.display_name = str(profile_data["display_name"]).strip()[:60]
        color = str(profile_data.get("avatar_color") or "").strip()
        if color.startswith("#") and len(color) in (4, 7):
            profile.avatar_color = color
        if profile_data.get("default_share_progress") is not None:
            profile.default_share_progress = bool(profile_data["default_share_progress"])
        for field in (
            "ui_size",
            "show_background_effects",
            "reader_image_size",
            "mobile_ui_size",
            "mobile_show_background_effects",
            "mobile_reader_image_size",
        ):
            if profile_data.get(field) is not None:
                setattr(profile, field, profile_data[field])
        profile.save()
        profile_restored = True

    for item in items or []:
        manga = _resolve_or_upsert_manga(
            manga_id=item.get("manga_id"),
            source=item.get("source"),
            url=item.get("url"),
            title=item.get("title"),
            external_id=item.get("external_id"),
            cover_image=item.get("cover_image"),
        )
        if manga is None:
            skipped += 1
            continue

        status = (item.get("status") or "").strip().lower()
        if status in VALID_LIBRARY_STATUSES:
            LibraryManga.objects.update_or_create(
                user=user,
                manga=manga,
                defaults={"status": status},
            )
            imported_library += 1

        verdict = (item.get("verdict") or "").strip().lower()
        body = (item.get("body") or "").strip()
        if verdict in VALID_VERDICTS and body:
            try:
                upsert_manga_note(
                    user=user,
                    manga=manga,
                    verdict=verdict,
                    body=body,
                    score=item.get("score"),
                    share_progress=bool(item.get("share_progress", False)),
                    is_spoiler=bool(item.get("is_spoiler", False)),
                )
                imported_verdicts += 1
            except ValueError:
                pass

    # Restore read chapters (History)
    for h in history_items or []:
        manga = _resolve_or_upsert_manga(
            manga_id=h.get("manga_id"),
            source=h.get("source"),
            url=h.get("url"),
            title=h.get("title"),
            external_id=h.get("external_id"),
            cover_image=h.get("cover_image"),
        )
        if manga is None:
            skipped += 1
            continue

        ch_num = str(h.get("chapter_number") or "").strip()
        ch_ext = str(h.get("chapter_external_id") or "").strip()
        chapter = None
        if h.get("chapter_id"):
            chapter = Chapter.objects.filter(id=h["chapter_id"], manga=manga).first()
        if chapter is None and ch_ext:
            chapter = Chapter.objects.filter(manga=manga, external_id=ch_ext).first()
        if chapter is None and ch_num:
            chapter = Chapter.objects.filter(manga=manga, number=ch_num).first()
        if chapter is None and ch_num:
            ch_url = h.get("chapter_url") or manga.url
            fallback_ext = ch_ext or (
                ch_url.rstrip("/").split("/")[-1] if ch_url else f"ch-{ch_num}"
            )
            try:
                num_val = float(h.get("chapter_number_value")) if h.get("chapter_number_value") is not None else float(ch_num)
            except (TypeError, ValueError):
                num_val = 0.0
            chapter, _ = Chapter.objects.get_or_create(
                manga=manga,
                external_id=fallback_ext,
                defaults={
                    "number": ch_num,
                    "number_value": num_val,
                    "title": h.get("chapter_title") or f"Chapter {ch_num}",
                    "url": ch_url,
                },
            )

        if chapter is None:
            skipped += 1
            continue

        History.objects.update_or_create(
            user=user,
            manga=manga,
            chapter=chapter,
            defaults={
                "page": max(1, int(h.get("page") or 1)),
                "total_pages": max(0, int(h.get("total_pages") or 0)),
            },
        )
        imported_history += 1

    # Restore cross-source links
    for lk in cross_source_links or []:
        m1 = _resolve_or_upsert_manga(
            manga_id=lk.get("manga_1_id"),
            source=lk.get("source_1"),
            url=lk.get("url_1"),
            title=lk.get("title_1"),
            external_id=lk.get("external_id_1"),
        )
        m2 = _resolve_or_upsert_manga(
            manga_id=lk.get("manga_2_id"),
            source=lk.get("source_2"),
            url=lk.get("url_2"),
            title=lk.get("title_2"),
            external_id=lk.get("external_id_2"),
        )
        if not m1 or not m2 or m1.id == m2.id:
            continue
        MangaCrossSourceLink.objects.get_or_create(
            user=user,
            manga_1=m1,
            manga_2=m2,
            defaults={
                "source_1": m1.source.name,
                "source_2": m2.source.name,
                "confirmed_by_user": True,
            },
        )
        imported_links += 1

    return {
        "imported_library": imported_library,
        "imported_verdicts": imported_verdicts,
        "imported_history": imported_history,
        "imported_links": imported_links,
        "profile_restored": profile_restored,
        "skipped": skipped,
    }
