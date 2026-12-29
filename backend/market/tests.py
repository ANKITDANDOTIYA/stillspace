from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from django.db import connections
from django.test import Client, TestCase, TransactionTestCase, override_settings
from django.utils import timezone

from .auth import COOKIE, issue
from .models import Account, Booking, Session


def client_for(account):
    client = Client(enforce_csrf_checks=True)
    client.cookies[COOKIE] = issue(account)
    client.get("/api/me/")
    client.defaults["HTTP_X_CSRFTOKEN"] = client.cookies["csrftoken"].value
    return client


def session_data():
    return {
        "title": "Morning practice", "category": "Yoga", "description": "Bring a mat",
        "start": (timezone.now() + timedelta(days=1)).isoformat(), "minutes": 45,
        "capacity": 1, "cover": 1,
    }


class MarketplaceTests(TestCase):
    def setUp(self):
        self.host = Account.objects.create(username="host", name="Host", role="creator")
        self.guest = Account.objects.create(username="guest", name="Guest")
        self.owner = client_for(self.host)
        self.user = client_for(self.guest)
        self.url = "/api/sessions/"
        self.json = "application/json"

    def test_roles_and_ownership(self):
        self.assertEqual(self.user.patch("/api/me/", {"role": "creator", "name": "New"}, self.json).json()["role"], "user")
        self.assertEqual(self.user.post(self.url, session_data(), self.json).status_code, 403)
        self.assertEqual(self.user.get("/api/creator/dashboard/").status_code, 403)
        self.assertEqual(self.user.post("/api/creator/", {}, self.json).json()["role"], "creator")
        result = self.owner.post(self.url, session_data(), self.json)
        self.assertEqual(result.status_code, 201)
        url = f"{self.url}{result.json()['id']}/"
        self.assertEqual(self.user.delete(url).status_code, 404)
        self.assertEqual(self.user.patch(url, {"title": "Other"}, self.json).status_code, 404)
        self.assertEqual(self.owner.patch(url, {"title": "Mine"}, self.json).json()["title"], "Mine")
        self.assertEqual(self.owner.delete(url).status_code, 204)
        self.assertEqual(self.client.get(self.url).json(), [])

    def test_booking_and_cancellation(self):
        item = self.owner.post(self.url, session_data(), self.json).json()
        url = f"{self.url}{item['id']}/"
        booking = {"session": item["id"]}
        self.assertEqual(self.client.post("/api/bookings/", booking, self.json).status_code, 401)
        self.assertEqual(self.owner.post("/api/bookings/", booking, self.json).status_code, 400)
        self.assertEqual(self.user.post("/api/bookings/", booking, self.json).status_code, 201)
        self.assertEqual(self.user.post("/api/bookings/", booking, self.json).status_code, 400)
        self.assertTrue(self.user.get(url).json()["reserved"])
        self.assertEqual(self.owner.get("/api/creator/dashboard/").json()["bookings"][0]["name"], "Guest")
        self.assertEqual(self.owner.get("/api/bookings/").json(), [])
        self.assertEqual(self.owner.delete(url).status_code, 204)
        self.assertTrue(self.user.get("/api/bookings/").json()[0]["session"]["cancelled"])
        self.assertEqual(self.client.get(self.url).json(), [])

    def test_csrf_and_invalid_cookie(self):
        self.assertEqual(self.user.post("/api/creator/", {}, self.json, HTTP_X_CSRFTOKEN="").status_code, 403)
        self.user.cookies[COOKIE] = "invalid"
        self.assertEqual(self.user.get("/api/bookings/").status_code, 401)
        self.assertEqual(self.user.get("/api/me/").status_code, 204)

    @override_settings(GITHUB_CLIENT_ID="id", GITHUB_CLIENT_SECRET="secret")
    @patch("market.auth.requests.get")
    @patch("market.auth.requests.post")
    def test_oauth_state_and_token(self, exchange, profile):
        path = "/api/auth/github/"
        callback = path + "callback/"
        self.client.get(path)
        self.client.get(callback, {"code": "code", "state": "wrong"})
        exchange.assert_not_called()
        start = self.client.get(path, {"next": "42"})
        state = parse_qs(urlsplit(start.url).query)["state"][0]
        exchange.return_value.json.return_value = {"access_token": "provider-token"}
        profile.return_value.json.return_value = {"login": "alice", "id": 123}
        result = self.client.get(callback, {"code": "code", "state": state})
        self.assertEqual(result.url, "/sessions/42")
        self.assertTrue(result.cookies[COOKIE]["httponly"])
        self.assertEqual(self.client.get("/api/me/").json()["name"], "alice")
        self.client.get(callback, {"code": "code", "state": state})
        exchange.assert_called_once()
        start = self.client.get(path, {"next": "creator"})
        state = parse_qs(urlsplit(start.url).query)["state"][0]
        result = self.client.get(callback, {"code": "code", "state": state})
        self.assertEqual(result.url, "/creator")
        self.assertEqual(Account.objects.filter(github_id=123).count(), 1)


class SignInTests(TestCase):
    def test_email_flow(self):
        client = Client(enforce_csrf_checks=True)
        register = "/api/auth/email/register/"
        login = "/api/auth/email/login/"
        values = {"email": "Test@example.org", "name": "Sam", "password": "strong-test-password"}
        self.assertEqual(client.post(register, values, "application/json").status_code, 403)
        client.get("/api/me/")

        def post(path, data):
            return client.post(path, data, "application/json", HTTP_X_CSRFTOKEN=client.cookies["csrftoken"].value)

        self.assertEqual(post(register, values).status_code, 201)
        self.assertEqual(client.get("/api/me/").json()["name"], "Sam")
        account = Account.objects.get(login_email="test@example.org")
        self.assertTrue(account.check_password(values["password"]))
        self.assertEqual(post("/api/auth/logout/", {}).status_code, 204)
        values["email"] = "test@example.org"
        self.assertEqual(post(register, values).status_code, 409)
        self.assertEqual(post(login, {**values, "password": "wrong"}).status_code, 400)
        self.assertEqual(post(login, values).status_code, 204)
        self.assertEqual(client.get("/api/me/").json()["id"], account.id)

    @override_settings(GOOGLE_CLIENT_ID="id", GOOGLE_CLIENT_SECRET="secret")
    @patch("market.auth.requests.get")
    @patch("market.auth.requests.post")
    def test_google_login(self, exchange, profile):
        path = "/api/auth/google/"
        start = self.client.get(path, {"next": "42"})
        query = parse_qs(urlsplit(start.url).query)
        self.assertEqual(query["scope"], ["openid profile"])
        params = {"state": query["state"][0], "code": "code"}
        self.client.get("/api/auth/github/callback/", params)
        exchange.assert_not_called()
        start = self.client.get(path, {"next": "42"})
        params["state"] = parse_qs(urlsplit(start.url).query)["state"][0]
        exchange.return_value.json.return_value = {"access_token": "provider-token"}
        profile.return_value.json.return_value = {
            "sub": "123", "name": "Asha", "picture": "https://example.org/" + "x" * 500,
        }
        response = self.client.get(path + "callback/", params)
        self.assertEqual(response.url, "/sessions/42")
        self.assertEqual(self.client.get("/api/me/").json()["name"], "Asha")
        self.assertEqual(Account.objects.get(google_id="123").role, "user")


class LastSeatTests(TransactionTestCase):
    def test_concurrent_booking(self):
        host = Account.objects.create(username="host", role="creator")
        item = Session.objects.create(creator=host, **session_data())
        users = [Account.objects.create(username=name) for name in ["first", "second"]]

        def reserve(user):
            try:
                return client_for(user).post("/api/bookings/", {"session": item.pk}, "application/json").status_code
            finally:
                connections.close_all()

        with ThreadPoolExecutor(2) as pool:
            self.assertCountEqual(pool.map(reserve, users), [201, 400])
        self.assertEqual(Booking.objects.count(), 1)
