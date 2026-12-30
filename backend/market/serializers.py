from django.conf import settings
from django.utils import timezone
from rest_framework import serializers

from .models import Account, Booking, ImageAsset, Session
import re
from uuid import UUID


class Profile(serializers.ModelSerializer):
    avatar = serializers.CharField(max_length=500, allow_blank=True, required=False)

    class Meta:
        model = Account
        fields = ["id", "name", "avatar", "role"]
        read_only_fields = ["role"]

    def validate_avatar(self, value):
        if value and (not self.instance or value != self.instance.avatar):
            if not value.startswith("https://"):
                raise serializers.ValidationError("Enter an HTTPS image URL.")
            serializers.URLField().run_validation(value)
        return value


class SessionData(serializers.ModelSerializer):
    creator = Profile(read_only=True)
    booked = serializers.IntegerField(read_only=True)
    minutes = serializers.IntegerField(min_value=10, max_value=480)
    capacity = serializers.IntegerField(min_value=1, max_value=500)
    cover = serializers.IntegerField(min_value=1, max_value=6)
    price_cents = serializers.IntegerField(min_value=0, max_value=100000, required=False)

    class Meta:
        model = Session
        fields = ["id", "title", "description", "category", "creator", "start",
                  "minutes", "capacity", "cover", "cover_image", "booked", "cancelled", "price_cents"]
        read_only_fields = ["cancelled"]

    def validate_start(self, value):
        if value <= timezone.now():
            raise serializers.ValidationError("Choose a future start time.")
        return value

    def validate_cover_image(self, value):
        if not value:
            return ""
        match = re.fullmatch(r"/api/images/([0-9a-f-]{36})/", value)
        request = self.context.get("request")
        try:
            key = UUID(match.group(1)) if match else None
        except ValueError:
            key = None
        if (not key or not request or not request.user.is_authenticated
                or not ImageAsset.objects.filter(pk=key, owner=request.user, purpose="cover").exists()):
            raise serializers.ValidationError("Choose an uploaded cover belonging to your account.")
        return value

    def validate_price_cents(self, value):
        if self.instance and self.instance.price_cents != value:
            raise serializers.ValidationError("The price is fixed after publication.")
        if value and value < 50:
            raise serializers.ValidationError("Choose free or at least $0.50.")
        if value and not settings.STRIPE_SECRET_KEY.startswith("sk_test_"):
            raise serializers.ValidationError("Stripe test mode is unavailable.")
        return value

    def validate_capacity(self, value):
        if self.instance and value < self.instance.bookings.count():
            raise serializers.ValidationError("Capacity must cover all existing bookings.")
        return value


class BookingData(serializers.ModelSerializer):
    attendee = Profile(read_only=True)
    session = SessionData(read_only=True)

    class Meta:
        model = Booking
        fields = ["id", "attendee", "session", "created"]
