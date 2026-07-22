"""Initialize database source rows from the active scraper registry."""

from django.core.management.base import BaseCommand

from api.models import Source
from api.source_registry import SOURCE_DEFINITIONS


class Command(BaseCommand):
    help = "Initialize default manga sources from the active scraper registry"

    def handle(self, *args, **kwargs):
        created_count = 0
        updated_count = 0

        for scraper_key, source_data in SOURCE_DEFINITIONS.items():
            if not source_data.get("is_active", True):
                continue
            source_fields = {
                field: value
                for field, value in source_data.items()
                if field != "scraper"
            }
            source, created = Source.objects.get_or_create(
                name=source_fields["name"],
                defaults=source_fields,
            )
            if created:
                created_count += 1
                self.stdout.write(self.style.SUCCESS(f"Created source: {source.name}"))
                continue

            changed = False
            for field, value in source_fields.items():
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
