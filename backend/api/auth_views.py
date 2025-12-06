from allauth.socialaccount.providers.google.views import GoogleOAuth2Adapter
from allauth.socialaccount.providers.oauth2.client import OAuth2Client
from dj_rest_auth.registration.views import SocialLoginView
import jwt
from allauth.socialaccount.providers.oauth2.client import OAuth2Error

# Monkey patch to add leeway support
def custom_verify_and_decode(
    *, credential, keys_url, issuer, audience, lookup_kid, verify_signature=True
):
    """Custom verify_and_decode with leeway support for clock skew"""
    from allauth.socialaccount.internal import jwtkit
    from allauth.socialaccount.adapter import get_adapter
    
    try:
        if verify_signature:
            alg, key = jwtkit.fetch_key(credential, keys_url, lookup_kid)
            algorithms = [alg]
        else:
            key = ""
            algorithms = None
        data = jwt.decode(
            credential,
            key=key,
            options={
                "verify_signature": verify_signature,
                "verify_iss": True,
                "verify_aud": True,
                "verify_exp": True,
            },
            issuer=issuer,
            audience=audience,
            algorithms=algorithms,
            leeway=300,  # 5 minutes leeway for clock skew
        )
        jwtkit.verify_jti(data)
        return data
    except jwt.PyJWTError as e:
        raise OAuth2Error("Invalid id_token") from e

# Apply the monkey patch
from allauth.socialaccount.internal import jwtkit
jwtkit.verify_and_decode = custom_verify_and_decode

class GoogleLogin(SocialLoginView):
    adapter_class = GoogleOAuth2Adapter
    callback_url = "http://localhost:3000/api/auth/callback/google"
    client_class = OAuth2Client
