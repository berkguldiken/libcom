"""Validated upstream image fetching for the image proxy endpoint."""

import ipaddress
import socket
from functools import lru_cache
from urllib.parse import urljoin, urlsplit

import requests
from requests.adapters import HTTPAdapter

from .source_registry import SOURCE_DEFINITIONS, normalize_source_name


MAX_IMAGE_BYTES = 15 * 1024 * 1024
ALLOWED_SCHEMES = {"https"}
LEGACY_SOURCE_HOSTS = {
    "asura": {"asuracomic.net"},
    "manhuaus": {"manhuaus.com"},
}

# Pooled HTTP session so /proxy/image reuses TLS connections across covers & reader chapters
_IMAGE_SESSION = requests.Session()
_IMAGE_ADAPTER = HTTPAdapter(pool_connections=16, pool_maxsize=32)
_IMAGE_SESSION.mount("https://", _IMAGE_ADAPTER)


def _source_hosts(source=None):
    source_key = normalize_source_name(source) if source else ""
    if source_key in SOURCE_DEFINITIONS:
        keys = [source_key] if SOURCE_DEFINITIONS[source_key].get("is_active", True) else []
    else:
        keys = [
            key for key, definition in SOURCE_DEFINITIONS.items()
            if definition.get("is_active", True)
        ]
    hosts = set()
    for key in keys:
        definition = SOURCE_DEFINITIONS.get(key, {})
        base_url = definition.get("base_url")
        if base_url:
            hostname = urlsplit(base_url).hostname
            if hostname:
                hosts.add(hostname.lower())
        hosts.update(LEGACY_SOURCE_HOSTS.get(key, set()))

    return hosts


@lru_cache(maxsize=256)
def _resolves_to_public_address(hostname):
    try:
        addresses = socket.getaddrinfo(hostname, None, type=socket.SOCK_STREAM)
    except OSError:
        return False

    for address in addresses:
        try:
            ip = ipaddress.ip_address(address[4][0])
        except ValueError:
            return False
        if (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_multicast
            or ip.is_reserved
            or ip.is_unspecified
        ):
            return False
    return True


def is_allowed_image_url(url, source=None):
    if not url:
        return False

    try:
        parsed = urlsplit(url)
        port = parsed.port
    except ValueError:
        return False
    hostname = (parsed.hostname or "").lower().rstrip(".")
    if parsed.scheme.lower() not in ALLOWED_SCHEMES or not hostname:
        return False
    if parsed.username or parsed.password or port not in (None, 443):
        return False
    if hostname in {"localhost", "metadata.google.internal"}:
        return False

    allowed_hosts = _source_hosts(source)
    if not any(hostname == host or hostname.endswith(f".{host}") for host in allowed_hosts):
        return False

    try:
        literal_ip = ipaddress.ip_address(hostname)
    except ValueError:
        return _resolves_to_public_address(hostname)

    return not (
        literal_ip.is_private
        or literal_ip.is_loopback
        or literal_ip.is_link_local
        or literal_ip.is_multicast
        or literal_ip.is_reserved
        or literal_ip.is_unspecified
    )


def _is_image_response(response):
    content_type = response.headers.get("Content-Type", "").split(";", 1)[0].lower()
    if not content_type.startswith("image/"):
        return False

    content_length = response.headers.get("Content-Length")
    if content_length:
        try:
            if int(content_length) > MAX_IMAGE_BYTES:
                return False
        except ValueError:
            return False
    return True


def fetch_image(url, headers, source=None):
    """Fetch one validated image, following at most two validated redirects."""
    current_url = url
    response = None
    try:
        for _ in range(2):
            if not is_allowed_image_url(current_url, source):
                return None
            response = _IMAGE_SESSION.get(
                current_url,
                headers=headers,
                stream=True,
                timeout=20,
                allow_redirects=False,
            )
            if 300 <= response.status_code < 400:
                location = response.headers.get("Location")
                response.close()
                if not location:
                    return None
                current_url = urljoin(current_url, location)
                continue
            if response.ok and _is_image_response(response):
                return response
            response.close()
            return None
    except requests.RequestException:
        if response is not None:
            response.close()
    return None
