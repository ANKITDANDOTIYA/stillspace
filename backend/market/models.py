from django.contrib.auth.models import AbstractUser
from django.db import models


class Account(AbstractUser):
    github_id = models.BigIntegerField(unique=True, null=True)
    google_id = models.CharField(max_length=255, unique=True, null=True)
    login_email = models.EmailField(unique=True, null=True)
    name = models.CharField(max_length=80)
    avatar = models.URLField(max_length=500, blank=True)
    role = models.CharField(max_length=7, choices=[("user", "User"), ("creator", "Creator")], default="user")


class Session(models.Model):
    CATEGORIES = ["Yoga", "Meditation", "Sound healing", "Breathwork", "Mindfulness"]
    creator = models.ForeignKey(Account, on_delete=models.PROTECT, related_name="sessions")
    title = models.CharField(max_length=100)
    category = models.CharField(max_length=20, choices=[(c, c) for c in CATEGORIES])
    description = models.TextField(max_length=2000)
    start = models.DateTimeField(db_index=True)
    minutes = models.PositiveIntegerField()
    capacity = models.PositiveIntegerField()
    cover = models.PositiveSmallIntegerField(default=1)
    cancelled = models.BooleanField(default=False)
    price_cents = models.PositiveIntegerField(default=0)


class Booking(models.Model):
    checkout_id = models.CharField(max_length=255, unique=True, null=True)
    attendee = models.ForeignKey(Account, on_delete=models.PROTECT, related_name="bookings")
    session = models.ForeignKey(Session, on_delete=models.PROTECT, related_name="bookings")
    created = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["attendee", "session"], name="one_booking_per_person")
        ]
