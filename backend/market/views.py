from django.db import transaction
from django.conf import settings
from django.db.models import Count
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework.decorators import api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .auth import COOKIE
from .models import Booking, Session
from .payments import checkout
from .serializers import BookingData, Profile, SessionData


@api_view(["GET"])
@permission_classes([AllowAny])
def features(request):
    return Response({"payments": settings.STRIPE_SECRET_KEY.startswith("sk_test_"),
                     "uploads": True, "storage": "s3" if settings.S3_BUCKET else "database"})


@ensure_csrf_cookie
@api_view(["GET", "PATCH"])
@permission_classes([AllowAny])
def profile(request):
    if not request.user.is_authenticated:
        if request.method == "PATCH":
            raise PermissionDenied()
        response = Response(status=204)
        if COOKIE in request.COOKIES:
            response.delete_cookie(COOKIE, path="/api/", samesite="Lax")
        return response
    if request.method == "PATCH":
        data = Profile(request.user, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        data.save()
    return Response(Profile(request.user).data)


@api_view(["POST"])
def logout(request):
    response = Response(status=204)
    response.delete_cookie(COOKIE, path="/api/", samesite="Lax")
    return response


@api_view(["POST"])
def become_creator(request):
    request.user.role = "creator"
    request.user.save(update_fields=["role"])
    return Response(Profile(request.user).data)


def require_creator(user):
    if not user.is_authenticated or user.role != "creator":
        raise PermissionDenied("A creator account is required.")


def catalog():
    return Session.objects.select_related("creator").annotate(booked=Count("bookings")).order_by("start", "id")


@api_view(["GET", "POST"])
@permission_classes([AllowAny])
def sessions(request):
    if request.method == "GET":
        items = catalog().filter(cancelled=False, start__gt=timezone.now())
        return Response(SessionData(items, many=True).data)
    require_creator(request.user)
    data = SessionData(data=request.data, context={"request": request})
    data.is_valid(raise_exception=True)
    item = data.save(creator=request.user)
    item.booked = 0
    return Response(SessionData(item).data, status=201)


@api_view(["GET", "PATCH", "DELETE"])
@permission_classes([AllowAny])
@transaction.atomic
def detail(request, pk):
    if request.method == "GET":
        item = get_object_or_404(catalog(), pk=pk)
        data = SessionData(item).data
        data["reserved"] = request.user.is_authenticated and item.bookings.filter(attendee=request.user).exists()
        return Response(data)
    require_creator(request.user)
    item = get_object_or_404(Session.objects.select_for_update(), pk=pk, creator=request.user)
    if item.cancelled or item.start <= timezone.now():
        raise ValidationError("Only upcoming sessions can be changed.")
    if request.method == "DELETE":
        if item.bookings.exists():
            item.cancelled = True
            item.save(update_fields=["cancelled"])
        else:
            item.delete()
        return Response(status=204)
    data = SessionData(item, data=request.data, partial=True, context={"request": request})
    data.is_valid(raise_exception=True)
    data.save()
    item.booked = item.bookings.count()
    return Response(SessionData(item).data)


@api_view(["GET"])
def creator_dashboard(request):
    require_creator(request.user)
    items = catalog().filter(creator=request.user).order_by("-start")
    guests = Booking.objects.filter(session__creator=request.user).select_related("attendee").order_by("-created")
    return Response({
        "sessions": SessionData(items, many=True).data,
        "bookings": [{"session": b.session_id, "name": b.attendee.name, "created": b.created} for b in guests],
    })


@api_view(["GET", "POST"])
@transaction.atomic
def bookings(request):
    if request.method == "GET":
        items = request.user.bookings.select_related("session__creator", "attendee").order_by("session__start")
        counts = dict(Session.objects.filter(pk__in=items.values("session_id")).annotate(
            total=Count("bookings")).values_list("pk", "total"))
        for item in items:
            item.session.booked = counts[item.session_id]
        return Response(BookingData(items, many=True).data)
    session_id = request.data.get("session") if isinstance(request.data, dict) else None
    if type(session_id) is not int or not 0 < session_id < 2**63:
        raise ValidationError("Choose a valid session.")
    item = get_object_or_404(Session.objects.select_for_update(), pk=session_id)
    if item.cancelled or item.start <= timezone.now():
        raise ValidationError("This session is no longer available.")
    if item.creator_id == request.user.pk:
        raise ValidationError("You host this session.")
    if item.bookings.filter(attendee=request.user).exists():
        raise ValidationError("You already booked this session.")
    if item.bookings.count() >= item.capacity:
        raise ValidationError("This session is full.")
    if item.price_cents:
        return Response({"checkout": checkout(request.user, item)})
    booking = Booking.objects.create(session=item, attendee=request.user)
    return Response({"id": booking.pk}, status=201)
