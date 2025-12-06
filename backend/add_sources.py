"""
Script to add FlameComics and AquaManga sources to the database
Run with: python manage.py shell < add_sources.py
"""
from api.models import Source

# Add FlameComics
flamecomics, created = Source.objects.get_or_create(
    name="FlameComics",
    defaults={
        "base_url": "https://flamecomics.xyz",
        "is_active": True,
        "version": "2.0",
        "lang": "en",
        "icon_url": "https://flamecomics.xyz/favicon.ico"
    }
)

if created:
    print("✅ FlameComics source created")
else:
    print("ℹ️  FlameComics source already exists")

# Add AquaManga  
aquamanga, created = Source.objects.get_or_create(
    name="AquaManga",
    defaults={
        "base_url": "https://aquareader.net",
        "is_active": True,
        "version": "1.0",
        "lang": "en",
        "icon_url": "https://aquareader.net/favicon.ico"
    }
)

if created:
    print("✅ AquaManga source created")
else:
    print("ℹ️  AquaManga source already exists")

print("\n📊 Current sources:")
for source in Source.objects.all():
    print(f"  - {source.name} ({source.base_url}) - Active: {source.is_active}")
