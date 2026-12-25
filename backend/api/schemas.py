from ninja import Schema
from typing import List, Optional
from datetime import datetime

class SourceSchema(Schema):
    id: int
    name: str
    base_url: str
    is_active: bool

class SourceCreateSchema(Schema):
    name: str
    base_url: str

class ChapterSchema(Schema):
    id: int
    title: Optional[str]
    number: str
    external_id: str
    url: str
    published_at: Optional[datetime]
    published_at_str: Optional[str]

class MangaSchema(Schema):
    id: int
    title: str
    description: Optional[str]
    cover_image: Optional[str]
    source_id: int
    source: SourceSchema  # Include full source object
    external_id: str
    url: str
    author: Optional[str]
    status: Optional[str]

class MangaDetailSchema(MangaSchema):
    chapters: List[ChapterSchema]

class ChapterImagesSchema(Schema):
    images: List[str]

class HistoryCreateSchema(Schema):
    manga_id: int
    chapter_id: int
    page: int = 1

class HistorySchema(Schema):
    id: int
    manga: MangaSchema
    chapter: ChapterSchema
    page: int
    total_pages: int
    last_read_at: datetime
    latest_chapter_number: Optional[str] = None

class LibraryUpdateSchema(Schema):
    manga_id: int
    status: str

class LibraryMangaSchema(Schema):
    id: int
    manga: MangaSchema
    status: str
    created_at: datetime
    unread_chapters: Optional[int] = None
    total_chapters: Optional[int] = None

class UserSettingsSchema(Schema):
    id: int
    # Desktop settings
    ui_size: str
    show_background_effects: bool
    reader_image_size: int
    # Mobile settings
    mobile_ui_size: str
    mobile_show_background_effects: bool
    mobile_reader_image_size: int
    updated_at: datetime

class UserSettingsUpdateSchema(Schema):
    # Desktop settings
    ui_size: Optional[str] = None
    show_background_effects: Optional[bool] = None
    reader_image_size: Optional[int] = None
    # Mobile settings
    mobile_ui_size: Optional[str] = None
    mobile_show_background_effects: Optional[bool] = None
    mobile_reader_image_size: Optional[int] = None

class MangaLinkCreateSchema(Schema):
    target_source: str
    target_url: str

class LinkedSourceSchema(Schema):
    manga_id: int
    source: str
    url: str
    title: str

class CanonicalMangaSchema(Schema):
    id: int
    title: str
    description: Optional[str]
    cover_image: Optional[str]
    mangas: List[MangaSchema]  # All manga instances from different sources
    created_at: datetime
    updated_at: datetime


# --- Circle Verdicts & Profile ---

class VerdictUpsertSchema(Schema):
    verdict: str
    score: Optional[float] = None
    body: str
    share_progress: bool = False
    is_spoiler: bool = False


class ProfileIdentityUpdateSchema(Schema):
    display_name: Optional[str] = None
    avatar_color: Optional[str] = None
    default_share_progress: Optional[bool] = None


class ImportItemSchema(Schema):
    manga_id: Optional[int] = None
    title: Optional[str] = None
    source: Optional[str] = None
    url: Optional[str] = None
    external_id: Optional[str] = None
    cover_image: Optional[str] = None
    status: Optional[str] = None
    verdict: Optional[str] = None
    score: Optional[float] = None
    body: Optional[str] = None
    share_progress: bool = False
    is_spoiler: bool = False


class ImportHistoryItemSchema(Schema):
    manga_id: Optional[int] = None
    title: Optional[str] = None
    source: Optional[str] = None
    url: Optional[str] = None
    external_id: Optional[str] = None
    cover_image: Optional[str] = None
    chapter_id: Optional[int] = None
    chapter_number: Optional[str] = None
    chapter_number_value: Optional[float] = None
    chapter_title: Optional[str] = None
    chapter_external_id: Optional[str] = None
    chapter_url: Optional[str] = None
    page: int = 1
    total_pages: int = 0


class ImportLinkItemSchema(Schema):
    manga_1_id: Optional[int] = None
    title_1: Optional[str] = None
    source_1: Optional[str] = None
    url_1: Optional[str] = None
    external_id_1: Optional[str] = None
    manga_2_id: Optional[int] = None
    title_2: Optional[str] = None
    source_2: Optional[str] = None
    url_2: Optional[str] = None
    external_id_2: Optional[str] = None


class ImportProfileSchema(Schema):
    display_name: Optional[str] = None
    avatar_color: Optional[str] = None
    default_share_progress: Optional[bool] = None
    ui_size: Optional[str] = None
    show_background_effects: Optional[bool] = None
    reader_image_size: Optional[int] = None
    mobile_ui_size: Optional[str] = None
    mobile_show_background_effects: Optional[bool] = None
    mobile_reader_image_size: Optional[int] = None


class ProfileImportPayloadSchema(Schema):
    items: List[ImportItemSchema] = []
    history: List[ImportHistoryItemSchema] = []
    cross_source_links: List[ImportLinkItemSchema] = []
    profile: Optional[ImportProfileSchema] = None
