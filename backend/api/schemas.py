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
