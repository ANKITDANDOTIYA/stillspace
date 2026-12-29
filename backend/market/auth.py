import secrets
import time

import jwt
import requests
from django.conf import settings
from django.http import JsonResponse
from django.shortcuts import redirect
from django.views.decorators.http import require_GET
from rest_framework.authentication import BaseAuthentication, SessionAuthentication
from rest_framework.exceptions import AuthenticationFailed

from .models import Account

COOKIE = "stillspace_access"
LIFETIME = 8 * 3600
CALLBACK = settings.PUBLIC_URL + "/api/auth/github/callback/"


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
def login(request):
    if not settings.GITHUB_CLIENT_ID or not settings.GITHUB_CLIENT_SECRET:
        return redirect("/signin?error=setup")
    state = secrets.token_urlsafe(32)
    request.session["oauth_state"] = state
    request.session["return_to"] = request.GET.get("next", "")
    params = requests.Request("GET", "https://github.com/login/oauth/authorize", params={
        "client_id": settings.GITHUB_CLIENT_ID, "state": state, "redirect_uri": CALLBACK,
    }).prepare()
    return redirect(params.url)


@require_GET
def callback(request):
    state = request.session.pop("oauth_state", "")
    code = request.GET.get("code")
    if not code or not state or not secrets.compare_digest(state.encode(), request.GET.get("state", "").encode()):
        return redirect("/signin?error=auth")
    try:
        response = requests.post("https://github.com/login/oauth/access_token", data={
            "client_id": settings.GITHUB_CLIENT_ID, "client_secret": settings.GITHUB_CLIENT_SECRET,
            "code": code, "redirect_uri": CALLBACK,
        }, headers={"Accept": "application/json"}, timeout=10)
        response.raise_for_status()
        token = response.json()["access_token"]
        response = requests.get("https://api.github.com/user", headers={
            "Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json",
        }, timeout=10)
        response.raise_for_status()
        profile = response.json()
        github_id = int(profile["id"])
        name = (profile.get("name") or profile["login"])[:80]
    except (requests.RequestException, KeyError, TypeError, ValueError):
        return redirect("/signin?error=auth")
    account, _ = Account.objects.get_or_create(github_id=github_id, defaults={
        "username": f"github-{github_id}", "name": name, "avatar": profile.get("avatar_url", ""),
    })
    if not account.is_active:
        return redirect("/signin?error=auth")
    target = request.session.pop("return_to", "")
    request.session.flush()
    destination = f"/sessions/{target}" if target.isascii() and target.isdigit() else "/dashboard"
    result = redirect(destination)
    result.set_cookie(COOKIE, issue(account), max_age=LIFETIME, httponly=True,
                      secure=settings.SECURE, samesite="Lax", path="/api/")
    return result
