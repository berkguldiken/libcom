from django.db import models
from django.contrib.auth.models import User
from django.contrib.postgres.search import SearchVectorField
from django.contrib.postgres.indexes import GinIndex

class Source(models.Model):
    name = models.CharField(max_length=100)
    base_url = models.URLField()
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    
    # Metadata from extension list
    icon_url = models.URLField(blank=True, null=True)
    version = models.CharField(max_length=20, default="1.0.0")
    lang = models.CharField(max_length=10, default="en")

    def __str__(self):
        return self.name

class Manga(models.Model):
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True, null=True)
    cover_image = models.URLField(blank=True, null=True)
    source = models.ForeignKey(Source, on_delete=models.CASCADE, related_name='mangas')
    external_id = models.CharField(max_length=255) # ID on the source website
    url = models.URLField() # Direct link to manga on source
    
    # Canonical grouping (for deduplication across sources)
    canonical_manga = models.ForeignKey('CanonicalManga', on_delete=models.SET_NULL, null=True, blank=True, related_name='mangas')
    
    # Metadata
    author = models.CharField(max_length=255, blank=True, null=True)
    status = models.CharField(max_length=50, blank=True, null=True) # Ongoing, Completed
    
    # Search optimization (PostgreSQL full-text search)
    search_vector = SearchVectorField(null=True, blank=True)
    
    # Discovery tracking for organic catalog building
    first_seen = models.DateTimeField(auto_now_add=True)
    last_seen = models.DateTimeField(auto_now=True)
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ('source', 'external_id')
        indexes = [
            GinIndex(fields=['search_vector']),
        ]

    def __str__(self):
        return self.title

class CanonicalManga(models.Model):
    """
    Represents a single manga across multiple sources.
    Groups Manga instances that are the same work from different sources.
    """
    title = models.CharField(max_length=255)  # Canonical/preferred title
    description = models.TextField(blank=True, null=True)  # Best/merged description
    cover_image = models.URLField(blank=True, null=True)  # Preferred cover
    
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    def __str__(self):
        return self.title
    
    def get_latest_update(self):
        """Get the most recent update time from all linked manga."""
        from django.db.models import Max
        latest = self.mangas.aggregate(Max('last_seen'))['last_seen__max']
        return latest if latest else self.updated_at

class Chapter(models.Model):
    manga = models.ForeignKey(Manga, on_delete=models.CASCADE, related_name='chapters')
    title = models.CharField(max_length=255, blank=True, null=True)
    number = models.CharField(max_length=50) # CharField because chapters can be "10.5"
    number_value = models.FloatField(default=0.0) # For sorting
    external_id = models.CharField(max_length=255)
    url = models.URLField() # Direct link to chapter
    images = models.JSONField(default=list, blank=True) # List of image URLs
    published_at = models.DateTimeField(blank=True, null=True)
    published_at_str = models.CharField(max_length=100, blank=True, null=True) # Store original date string
    
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-number_value'] # Default to latest first (numeric)
        unique_together = ('manga', 'external_id')

    def __str__(self):
        return f"{self.manga.title} - Ch. {self.number}"

class LibraryManga(models.Model):
    READING = 'reading'
    COMPLETED = 'completed'
    ON_HOLD = 'on_hold'
    DROPPED = 'dropped'
    PLAN_TO_READ = 'plan_to_read'
    
    STATUS_CHOICES = [
        (READING, 'Reading'),
        (COMPLETED, 'Completed'),
        (ON_HOLD, 'On Hold'),
        (DROPPED, 'Dropped'),
        (PLAN_TO_READ, 'Plan to Read'),
    ]

    manga = models.ForeignKey(Manga, on_delete=models.CASCADE, related_name='library_entries')
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='library_entries', null=True, blank=True)
    status = models.CharField(max_length=50, choices=STATUS_CHOICES, default=READING)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        # Unique per user and manga
        unique_together = ('user', 'manga')

    def __str__(self):
        return f"{self.manga.title} ({self.status})"

class History(models.Model):
    manga = models.ForeignKey(Manga, on_delete=models.CASCADE, related_name='history_entries')
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='history_entries', null=True, blank=True)
    chapter = models.ForeignKey(Chapter, on_delete=models.CASCADE)
    page = models.IntegerField(default=1)
    total_pages = models.IntegerField(default=0)
    last_read_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-last_read_at']
        # Track history per user per chapter
        unique_together = ('user', 'manga', 'chapter')

    def __str__(self):
        return f"{self.manga.title} - {self.chapter.number}"

class UserProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='profile')
    
    # Circle identity & privacy defaults
    display_name = models.CharField(max_length=60, blank=True, default='')
    avatar_color = models.CharField(max_length=16, blank=True, default='#e63946')
    default_share_progress = models.BooleanField(default=False)

    # Settings
    selected_sources = models.JSONField(default=list) # List of source IDs or names
    
    # Desktop UI Settings
    ui_size = models.CharField(max_length=15, default='medium')  # extra-small, small, medium, large
    show_background_effects = models.BooleanField(default=True)
    
    # Desktop Reader Settings
    reader_image_size = models.IntegerField(default=100) # 20-100% scale
    
    # Mobile UI Settings
    mobile_ui_size = models.CharField(max_length=15, default='small')
    mobile_show_background_effects = models.BooleanField(default=False)  # Off by default for performance
    
    # Mobile Reader Settings
    mobile_reader_image_size = models.IntegerField(default=100)
    
    # Metadata
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    
    def __str__(self):
        return f"{self.user.username}'s Profile"


class MangaNote(models.Model):
    """One editable Circle Verdict note per user per manga."""
    PEAK = 'peak'
    GOOD = 'good'
    MID = 'mid'
    SKIP = 'skip'

    VERDICT_CHOICES = [
        (PEAK, 'Peak Manga'),
        (GOOD, 'Recommended'),
        (MID, 'Mixed'),
        (SKIP, 'Not Recommended'),
    ]

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='manga_notes')
    manga = models.ForeignKey(Manga, on_delete=models.CASCADE, related_name='circle_notes')
    verdict = models.CharField(max_length=16, choices=VERDICT_CHOICES, default=GOOD)
    score = models.DecimalField(max_digits=3, decimal_places=1, null=True, blank=True)
    body = models.TextField()
    share_progress = models.BooleanField(default=False)
    progress_label = models.CharField(max_length=120, blank=True, default='')
    is_spoiler = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ('user', 'manga')
        ordering = ['-updated_at']
        indexes = [
            models.Index(fields=['manga', '-updated_at']),
            models.Index(fields=['verdict']),
        ]

    def __str__(self):
        return f"{self.user.username} on {self.manga.title} ({self.verdict})"

class MangaCrossSourceLink(models.Model):
    """
    Stores user-confirmed links between the same manga on different sources.
    Example: "The Last Adventurer" on Asura = "Maplestory: The Last Adventurer" on FlameComics
    """
    manga_1 = models.ForeignKey(Manga, on_delete=models.CASCADE, related_name='links_as_source_1')
    manga_2 = models.ForeignKey(Manga, on_delete=models.CASCADE, related_name='links_as_source_2')
    
    # Store source names for quick reference (denormalized for performance)
    source_1 = models.CharField(max_length=50)
    source_2 = models.CharField(max_length=50)
    
    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name='cross_source_links', null=True, blank=True)
    
    # Track if user confirmed or auto-detected
    confirmed_by_user = models.BooleanField(default=True)
    rejected_by_user = models.BooleanField(default=False)
    
    created_at = models.DateTimeField(auto_now_add=True)
    
    class Meta:
        # Prevent duplicate links per user
        unique_together = [['user', 'manga_1', 'manga_2']]
        indexes = [
            models.Index(fields=['manga_1']),
            models.Index(fields=['manga_2']),
        ]
    
    def __str__(self):
        return f"{self.manga_1.title} ({self.source_1}) ↔ {self.manga_2.title} ({self.source_2})"
