from django.utils import timezone
from rest_framework import serializers

from .models import Account, Booking, Session


class Profile(serializers.ModelSerializer):
    class Meta:
        model = Account
        fields = ["id", "name", "avatar", "role"]
        read_only_fields = ["role"]

    def validate_avatar(self, value):
        if value and not value.startswith("https://"):
            raise serializers.ValidationError("Enter an HTTPS image URL.")
        return value


class SessionData(serializers.ModelSerializer):
    creator = Profile(read_only=True)
    booked = serializers.IntegerField(read_only=True)
    minutes = serializers.IntegerField(min_value=10, max_value=480)
    capacity = serializers.IntegerField(min_value=1, max_value=500)
    cover = serializers.IntegerField(min_value=1, max_value=6)

    class Meta:
        model = Session
        fields = ["id", "title", "description", "category", "creator", "start",
                  "minutes", "capacity", "cover", "booked", "cancelled"]
        read_only_fields = ["cancelled"]

    def validate_start(self, value):
        if value <= timezone.now():
            raise serializers.ValidationError("Choose a future start time.")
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
