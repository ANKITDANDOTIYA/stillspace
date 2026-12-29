import secrets
import time

import jwt
import requests
from django.conf import settings
from django.middleware.csrf import rotate_token
from django.shortcuts import redirect
from django.views.decorators.http import require_GET
from rest_framework.authentication import BaseAuthentication, SessionAuthentication
from rest_framework.exceptions import AuthenticationFailed

from .models import Account

COOKIE = "stillspace_access"
LIFETIME = 8 * 3600
PROVIDERS = {
    "github": (
        "https://github.com/login/oauth/authorize",
        "https://github.com/login/oauth/access_token",
        "https://api.github.com/user",
    ),
    "google": (
        "https://accounts.google.com/o/oauth2/v2/auth",
        "https://oauth2.googleapis.com/token",
        "https://openidconnect.googleapis.com/v1/userinfo",
    ),
}


def credentials(provider):
    key = provider.upper()
    return getattr(settings, f"{key}_CLIENT_ID"), getattr(settings, f"{key}_CLIENT_SECRET")


def callback_url(provider):
    return f"{settings.PUBLIC_URL}/api/auth/{provider}/callback/"


def sign_in(request, account, response):
    rotate_token(request)
    response.set_cookie(COOKIE, issue(account), max_age=LIFETIME, httponly=True,
                        secure=settings.SECURE, samesite="Lax", path="/api/")
    return response


def issue(account):
    now = int(time.time())
    return jwt.encode({
        "sub": str(account.pk), "iat": now, "exp": now + LIFETIME,
        "aud": "stillspace", "iss": settings.PUBLIC_URL,
    }, settings.SECRET_KEY, algorithm="HS256")


class CookieJWT(BaseAuthentication):
    def authenticate_header(self, request):
        return "Bearer"

    def authenticate(self, request):
        token = request.COOKIES.get(COOKIE)
        if not token:
            return None
        try:
            claims = jwt.decode(token, settings.SECRET_KEY, algorithms=["HS256"],
                                audience="stillspace", issuer=settings.PUBLIC_URL,
                                options={"require": ["sub", "iat", "exp"]})
            account = Account.objects.get(pk=int(claims["sub"]), is_active=True)
        except (jwt.InvalidTokenError, Account.DoesNotExist, ValueError):
            if request.method == "GET" and request.path == "/api/me/":
                return None
            raise AuthenticationFailed("Please sign in again.")
        SessionAuthentication().enforce_csrf(request)
        return account, token


@require_GET
def login(request, provider="github"):
    client_id, secret = credentials(provider)
    target = request.GET.get("next", "")
    if target not in ("creator", "dashboard") and not (target.isascii() and target.isdigit()):
        target = ""
    if not client_id or not secret:
        return redirect(f"/signin?error=setup&provider={provider}&next={target}")
    state = secrets.token_urlsafe(32)
    request.session["oauth_state"] = provider + ":" + state
    request.session["return_to"] = target
    query = {"client_id": client_id, "state": state, "redirect_uri": callback_url(provider)}
    if provider == "google":
        query.update(response_type="code", scope="openid profile")
    params = requests.Request("GET", PROVIDERS[provider][0], params=query).prepare()
    return redirect(params.url)


@require_GET
def callback(request, provider="github"):
    state = request.session.pop("oauth_state", "")
    code = request.GET.get("code")
    supplied = provider + ":" + request.GET.get("state", "")
    target = request.session.pop("return_to", "")
    failure = f"/signin?error=auth&provider={provider}&next={target}"
    if not code or not state or not secrets.compare_digest(state.encode(), supplied.encode()):
        return redirect(failure)
    client_id, secret = credentials(provider)
    _, token_url, profile_url = PROVIDERS[provider]
    try:
        response = requests.post(token_url, data={
            "client_id": client_id, "client_secret": secret, "grant_type": "authorization_code",
            "code": code, "redirect_uri": callback_url(provider),
        }, headers={"Accept": "application/json"}, timeout=10)
        response.raise_for_status()
        token = response.json()["access_token"]
        response = requests.get(profile_url, headers={
            "Authorization": f"Bearer {token}", "Accept": "application/json",
        }, timeout=10)
        response.raise_for_status()
        profile = response.json()
        if provider == "google":
            subject = profile["sub"]
            if not isinstance(subject, str) or not 0 < len(subject) <= 255:
                return redirect(failure)
            identity = {"google_id": subject}
            name = profile.get("name") or "Google user"
            avatar = profile.get("picture", "")
        else:
            identity = {"github_id": int(profile["id"])}
            name = profile.get("name") or profile["login"]
            avatar = profile.get("avatar_url", "")
    except (requests.RequestException, KeyError, TypeError, ValueError):
        return redirect(failure)
    # Some identity providers return signed photo URLs longer than the profile field.
    if not isinstance(avatar, str) or len(avatar) > 500 or not avatar.startswith("https://"):
        avatar = ""
    account, _ = Account.objects.get_or_create(**identity, defaults={
        "username": provider + "-" + secrets.token_hex(16), "name": name[:80], "avatar": avatar,
    })
    if not account.is_active:
        return redirect(failure)
    request.session.flush()
    destination = "/creator" if target == "creator" else "/dashboard"
    if target.isascii() and target.isdigit():
        destination = f"/sessions/{target}"
    return sign_in(request, account, redirect(destination))
