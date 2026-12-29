import secrets

from django.contrib.auth.hashers import make_password
from django.db import IntegrityError, transaction
from django.views.decorators.csrf import csrf_protect
from rest_framework import serializers
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from .auth import sign_in
from .models import Account


class EmailLogin(serializers.Serializer):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(max_length=128, trim_whitespace=False)

    def validate_email(self, value):
        return value.lower()


class Registration(EmailLogin):
    name = serializers.CharField(max_length=80)
    password = serializers.CharField(min_length=8, max_length=128, trim_whitespace=False)

    def validate_password(self, value):
        if not value.strip():
            raise serializers.ValidationError("Enter a password.")
        return value


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@csrf_protect
def register(request):
    form = Registration(data=request.data)
    form.is_valid(raise_exception=True)
    values = form.validated_data
    try:
        with transaction.atomic():
            account = Account.objects.create_user(
                username="email-" + secrets.token_hex(16), login_email=values["email"],
                name=values["name"], password=values["password"],
            )
    except IntegrityError:
        return Response({"detail": "Email already registered. Sign in instead."}, status=409)
    return sign_in(request, account, Response(status=201))


@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@csrf_protect
def email_login(request):
    form = EmailLogin(data=request.data)
    form.is_valid(raise_exception=True)
    account = Account.objects.filter(login_email=form.validated_data["email"], is_active=True).first()
    password = form.validated_data["password"]
    if account is None:
        make_password(password)
    if not account or not account.check_password(password):
        return Response({"detail": "Incorrect email or password."}, status=400)
    return sign_in(request, account, Response(status=204))
