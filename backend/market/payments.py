import stripe
from django.conf import settings
from django.db import transaction
from django.http import HttpResponse
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST
from rest_framework.decorators import api_view
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response

from .models import Account, Booking, Session


def gateway():
    if not settings.STRIPE_SECRET_KEY.startswith("sk_test_"):
        raise ValidationError("Stripe test mode is unavailable.")
    return stripe.StripeClient(settings.STRIPE_SECRET_KEY)


def checkout(user, item):
    base = f"{settings.PUBLIC_URL}/sessions/{item.pk}"
    try:
        result = gateway().v1.checkout.sessions.create({
            "mode": "payment", "payment_method_types": ["card"],
            "success_url": base + "?checkout={CHECKOUT_SESSION_ID}",
            "cancel_url": base + "?cancelled=1",
            "metadata": {"session": str(item.pk), "attendee": str(user.pk)},
            "line_items": [{"quantity": 1, "price_data": {
                "currency": "usd", "unit_amount": item.price_cents,
                "product_data": {"name": item.title},
            }}],
        })
    except stripe.StripeError:
        raise ValidationError("Checkout is unavailable. Please try again.")
    return result.url


@transaction.atomic
def fulfill(payment):
    if (payment.livemode or payment.mode != "payment" or payment.payment_status != "paid"
            or payment.currency != "usd" or not payment.payment_intent):
        raise ValidationError("Payment could not be verified.")
    if not all(str(payment.metadata.get(key, "")).isdigit() for key in ("session", "attendee")):
        raise ValidationError("Invalid payment metadata.")
    item = Session.objects.select_for_update().filter(pk=payment.metadata["session"]).first()
    attendee = Account.objects.filter(pk=payment.metadata["attendee"], is_active=True).first()
    if Booking.objects.filter(checkout_id=payment.id).exists():
        return True
    if (not item or not attendee or not item.price_cents or item.price_cents != payment.amount_total
            or item.cancelled or item.start <= timezone.now() or item.creator_id == attendee.id
            or item.bookings.filter(attendee=attendee).exists() or item.bookings.count() >= item.capacity):
        gateway().v1.refunds.create(
            {"payment_intent": payment.payment_intent}, options={"idempotency_key": "refund-" + payment.id}
        )
        return False
    Booking.objects.create(session=item, attendee=attendee, checkout_id=payment.id)
    return True


@api_view(["POST"])
def confirm(request):
    identifier = request.data.get("checkout") if isinstance(request.data, dict) else None
    if not isinstance(identifier, str) or not identifier.startswith("cs_test_") or len(identifier) > 255:
        raise ValidationError("Invalid checkout.")
    try:
        payment = gateway().v1.checkout.sessions.retrieve(identifier)
        if (payment.metadata.get("attendee") != str(request.user.pk)
                or payment.metadata.get("session") != str(request.data.get("session"))):
            raise ValidationError("This payment does not match your session.")
        if not fulfill(payment):
            raise ValidationError("The session is unavailable. Your test payment was refunded.")
    except stripe.StripeError:
        raise ValidationError("Payment verification failed. Please retry.")
    return Response({"confirmed": True})


@csrf_exempt
@require_POST
def webhook(request):
    if not settings.STRIPE_WEBHOOK_SECRET or not settings.STRIPE_SECRET_KEY.startswith("sk_test_"):
        return HttpResponse(status=404)
    try:
        event = stripe.Webhook.construct_event(
            request.body, request.headers.get("Stripe-Signature", ""), settings.STRIPE_WEBHOOK_SECRET
        )
        if event.type == "checkout.session.completed":
            fulfill(event.data.object)
    except (ValueError, stripe.SignatureVerificationError, ValidationError, KeyError):
        return HttpResponse(status=400)
    except stripe.StripeError:
        return HttpResponse(status=503)
    return HttpResponse(status=204)
