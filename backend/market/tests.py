from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from unittest.mock import patch
from types import SimpleNamespace
from io import BytesIO
from PIL import Image
from django.core.files.uploadedfile import SimpleUploadedFile
from urllib.parse import parse_qs, urlsplit

from django.db import connections
from django.test import Client, TestCase, TransactionTestCase, override_settings
from django.utils import timezone

from .auth import COOKIE, issue
from .models import Account, Booking, ImageAsset, Session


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


class BonusTests(TestCase):
    def setUp(self):
        self.host = Account.objects.create(username="host", role="creator")
        self.guest = Account.objects.create(username="guest")
        self.client = client_for(self.guest)

    @override_settings(STRIPE_SECRET_KEY="sk_test_example", STRIPE_WEBHOOK_SECRET="whsec_example")
    @patch("market.payments.gateway")
    def test_checkout(self, gateway):
        item = Session.objects.create(creator=self.host, price_cents=500, **session_data())
        checkout = gateway.return_value.v1.checkout.sessions
        checkout.create.return_value.url = "https://checkout.stripe.com/test"
        result = self.client.post("/api/bookings/", {"session": item.pk}, "application/json")
        self.assertEqual(result.json()["checkout"], checkout.create.return_value.url)
        self.assertEqual(checkout.create.call_args.args[0]["line_items"][0]["price_data"]["unit_amount"], 500)
        self.assertFalse(Booking.objects.exists())
        payment = SimpleNamespace(id="cs_test_sample", livemode=False, mode="payment", payment_status="unpaid",
                                  currency="usd", amount_total=500, payment_intent="pi_test",
                                  metadata={"attendee": str(self.guest.pk), "session": str(item.pk)})
        checkout.retrieve.return_value = payment
        payload = {"checkout": payment.id, "session": item.pk}
        url = "/api/payments/confirm/"
        self.assertEqual(self.client.post(url, payload, "application/json").status_code, 400)
        payment.payment_status = "paid"
        self.assertEqual(client_for(self.host).post(url, payload, "application/json").status_code, 400)
        for _ in range(2):
            self.assertEqual(self.client.post(url, payload, "application/json").status_code, 200)
        self.assertEqual(Booking.objects.count(), 1)
        self.assertEqual(self.client.post("/api/payments/webhook/", {}, "application/json").status_code, 400)

    @override_settings(S3_BUCKET="avatars", S3_ENDPOINT="https://storage.example.org")
    @patch("market.storage.client")
    def test_upload(self, store):
        url = "/api/me/avatar/"
        self.assertEqual(self.client.post(url, {"avatar": SimpleUploadedFile("bad.png", b"abc")}).status_code, 400)
        image = BytesIO()
        Image.new("RGB", (800, 400)).save(image, format="PNG")
        result = self.client.post(url, {"avatar": SimpleUploadedFile("image.png", image.getvalue())})
        self.assertEqual(result.status_code, 200)
        data = store.return_value.put_object.call_args.kwargs["Body"]
        self.assertEqual(Image.open(BytesIO(data)).size, (512, 256))
        store.return_value.get_object.return_value = {"Body": BytesIO(data)}
        self.assertEqual(self.client.get(result.json()["avatar"]).content, data)

    @override_settings(S3_BUCKET="")
    def test_device_images_and_cover_ownership(self):
        image = BytesIO()
        Image.new("RGB", (800, 400), "green").save(image, format="PNG")

        def file():
            return SimpleUploadedFile("image.png", image.getvalue(), content_type="image/png")

        avatar = self.client.post("/api/me/avatar/", {"avatar": file()})
        self.assertEqual(avatar.status_code, 200)
        url = avatar.json()["avatar"]
        self.assertEqual(self.client.get(url).status_code, 200)
        self.assertEqual(ImageAsset.objects.get(purpose="avatar").storage, "database")
        self.assertEqual(self.client.post("/api/cover-images/", {"cover": file()}).status_code, 403)
        host = Account.objects.create(username="creator", role="creator")
        owner = client_for(host)
        cover = owner.post("/api/cover-images/", {"cover": file()}).json()["url"]
        self.assertEqual(self.client.get(cover).status_code, 404)
        self.assertEqual(owner.get(cover).status_code, 200)
        other = Account.objects.create(username="other", role="creator")
        self.assertEqual(client_for(other).post("/api/sessions/", {**session_data(), "cover_image": cover}, "application/json").status_code, 400)
        created = owner.post("/api/sessions/", {**session_data(), "cover_image": cover}, "application/json")
        self.assertEqual(created.status_code, 201)
        self.assertEqual(self.client.get(cover).status_code, 200)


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
