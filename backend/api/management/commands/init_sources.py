"""
Django management command to initialize default sources
Usage: python manage.py init_sources
"""
from django.core.management.base import BaseCommand
from api.models import Source

class Command(BaseCommand):
    help = 'Initialize default manga sources in the database'

    def handle(self, *args, **kwargs):
        """Create default sources if they don't exist"""
        
        sources_to_create = [
            {
                'name': 'AsuraScans',
                'base_url': 'https://asuracomic.net',
                'version': '1.4',
                'lang': 'en',
                'icon_url': 'https://asuracomic.net/favicon.ico',
                'scraper_key': 'asura'
            },
            {
                'name': 'FlameComics',
                'base_url': 'https://flamecomics.xyz',
                'version': '2.0',
                'lang': 'en',
                'icon_url': 'https://flamecomics.xyz/favicon.ico',
                'scraper_key': 'flamecomics'
            },
            {
                'name': 'AquaManga',
                'base_url': 'https://aquareader.net',
                'version': '1.0',
                'lang': 'en',
                'icon_url': 'https://aquareader.net/favicon.ico',
                'scraper_key': 'aquamanga'
            },
            {
                'name': 'MangaDex',
                'base_url': 'https://mangadex.org',
                'version': '1.0',
                'lang': 'en',
                'icon_url': 'https://mangadex.org/favicon.ico',
                'scraper_key': 'mangadex'
            },
            {
                'name': 'ManhuaUS',
                'base_url': 'https://manhuaus.com',
                'version': '1.0',
                'lang': 'en',
                'icon_url': 'https://manhuaus.com/favicon.ico',
                'scraper_key': 'manhuaus'
            },
            {
                'name': 'Thunder Scans',
                'base_url': 'https://en-thunderscans.com',
                'version': '1.0',
                'lang': 'en',
                'icon_url': 'https://en-thunderscans.com/favicon.ico',
                'scraper_key': 'thunderscans'
            },
            {
                'name': 'Vortex Scans',
                'base_url': 'https://vortexscans.org',
                'version': '1.0',
                'lang': 'en',
                'icon_url': 'https://vortexscans.org/favicon.ico',
                'scraper_key': 'vortexscans'
            },
        ]
        
        created_count = 0
        updated_count = 0
        
        for source_data in sources_to_create:
            scraper_key = source_data.pop('scraper_key')
            
            source, created = Source.objects.get_or_create(
                name=source_data['name'],
                defaults=source_data
            )
            
            if created:
                created_count += 1
                self.stdout.write(
                    self.style.SUCCESS(f'✅ Created source: {source.name}')
                )
            else:
                # Update existing source with new data
                for key, value in source_data.items():
                    setattr(source, key, value)
                source.save()
                updated_count += 1
                self.stdout.write(
                    self.style.WARNING(f'ℹ️  Updated source: {source.name}')
                )
        
        self.stdout.write(
            self.style.SUCCESS(
                f'\n📊 Summary: {created_count} created, {updated_count} updated'
            )
        )
        
        # Display all sources
        self.stdout.write(self.style.SUCCESS('\n📚 Current sources:'))
        for source in Source.objects.all():
            status = '🟢' if source.is_active else '🔴'
            self.stdout.write(
                f'  {status} {source.name} ({source.base_url})'
            )
