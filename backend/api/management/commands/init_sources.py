"""Initialize database source rows from the active scraper registry."""

from django.core.management.base import BaseCommand

from api.models import Source
from api.scrapers import SCRAPERS
from api.source_registry import SOURCE_DEFINITIONS


class Command(BaseCommand):
    help = "Initialize default manga sources from the active scraper registry"

    def handle(self, *args, **kwargs):
        created_count = 0
        updated_count = 0

        for scraper_key in SCRAPERS:
            source_data = SOURCE_DEFINITIONS.get(scraper_key)
            if not source_data:
                self.stderr.write(
                    self.style.WARNING(
                        f"Skipping {scraper_key}: source metadata is not configured"
                    )
                )
                continue

            source, created = Source.objects.get_or_create(
                name=source_data["name"],
                defaults=source_data,
            )
            if created:
                created_count += 1
                self.stdout.write(self.style.SUCCESS(f"Created source: {source.name}"))
                continue

            changed = False
            for field, value in source_data.items():
                if getattr(source, field) != value:
                    setattr(source, field, value)
                    changed = True
            if changed:
                source.save()
                updated_count += 1
                self.stdout.write(self.style.WARNING(f"Updated source: {source.name}"))

        self.stdout.write(
            self.style.SUCCESS(
                f"Sources initialized: {created_count} created, {updated_count} updated"
            )
        )
