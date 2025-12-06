import logging
from django.conf import settings
from django.http import JsonResponse, HttpResponseForbidden
from django.urls import resolve

logger = logging.getLogger(__name__)

class LockdownMiddleware:
    """
    Middleware to block access to the API unless a valid lockdown cookie is present.
    Only applies if LOCKDOWN_PASSWORD is set in settings.
    """
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        # 1. Check if lockdown is enabled
        lockdown_password = getattr(settings, 'LOCKDOWN_PASSWORD', None)
        if not lockdown_password:
            return self.get_response(request)

        # 2. Define exempt paths (e.g., verification endpoint, admin, static)
        path = request.path_info
        
        # Always allow the verification endpoint (check both with and without /api prefix)
        if path in ['/lockdown/verify', '/lockdown/verify/', '/api/lockdown/verify', '/api/lockdown/verify/']:
            return self.get_response(request)
        
        # Always allow authentication endpoints (for JWT token exchange and refresh)
        if path.startswith('/api/dj-rest-auth/') or path.startswith('/dj-rest-auth/'):
            return self.get_response(request)
            
        # Allow admin interface (optional, but usually good to keep accessible for admins)
        if path.startswith('/admin/'):
            return self.get_response(request)
            
        # Allow static/media files if served by Django (usually dev only)
        if path.startswith('/static/') or path.startswith('/media/'):
            return self.get_response(request)

        # 3. Check for valid signed cookie
        try:
            # We use 'lockdown_access' as the cookie name
            # The value should match the current LOCKDOWN_PASSWORD hash or just be "granted" signed with salt
            # To be robust, let's sign the actual password hash or a session token.
            # Simple approach: Sign the string "granted"
            access = request.get_signed_cookie('lockdown_access', salt='lockdown')
            if access == 'granted':
                return self.get_response(request)
        except Exception:
            pass

        # 4. Block request
        logger.warning(f"Blocked unauthorized access to {path} (Lockdown enabled)")
        return JsonResponse(
            {'error': 'Access denied. Website is in lockdown mode.'}, 
            status=403
        )
