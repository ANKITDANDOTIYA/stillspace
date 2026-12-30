from io import BytesIO
from uuid import uuid4

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from django.conf import settings
from django.http import HttpResponse, Http404
from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework.decorators import api_view, parser_classes
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response

from .models import Account
from .serializers import Profile


def client():
    return boto3.client(
        "s3", endpoint_url=settings.S3_ENDPOINT, region_name="us-east-1",
        aws_access_key_id=settings.S3_ACCESS_KEY, aws_secret_access_key=settings.S3_SECRET_KEY,
        config=Config(s3={"addressing_style": "path"}, connect_timeout=3, read_timeout=5,
                      retries={"max_attempts": 1}),
    )


def resize(file):
    if not file or file.size > 2 * 1024 * 1024:
        raise ValidationError("Choose an image up to 2 MB.")
    try:
        with Image.open(file, formats=("PNG", "JPEG", "WEBP")) as image:
            if image.width * image.height > 16_000_000:
                raise ValidationError("Choose an image under 16 megapixels.")
            image.thumbnail((512, 512))
            output = BytesIO()
            ImageOps.exif_transpose(image).convert("RGB").save(output, "JPEG", quality=88)
            return output.getvalue()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
        raise ValidationError("Choose a valid JPEG, PNG or WebP image.")


@api_view(["POST"])
@parser_classes([MultiPartParser])
def upload(request):
    if not settings.S3_BUCKET:
        return Response({"detail": "Image uploads are unavailable here."}, status=503)
    data = resize(request.FILES.get("avatar"))
    key = uuid4()
    try:
        store = client()
        if settings.S3_ENDPOINT == "http://storage:9000":
            try:
                store.head_bucket(Bucket=settings.S3_BUCKET)
            except ClientError as error:
                if error.response["ResponseMetadata"]["HTTPStatusCode"] != 404:
                    raise
                store.create_bucket(Bucket=settings.S3_BUCKET)
        store.put_object(Bucket=settings.S3_BUCKET, Key=f"{key}.jpg", Body=data, ContentType="image/jpeg")
    except (BotoCoreError, ClientError):
        return Response({"detail": "Image storage is unavailable. Try again."}, status=503)
    request.user.avatar = f"/api/avatars/{key}/"
    request.user.save(update_fields=["avatar"])
    return Response(Profile(request.user).data)


def avatar(request, key):
    if not settings.S3_BUCKET or not Account.objects.filter(avatar=f"/api/avatars/{key}/").exists():
        raise Http404()
    try:
        data = client().get_object(Bucket=settings.S3_BUCKET, Key=f"{key}.jpg")["Body"].read()
    except (BotoCoreError, ClientError):
        return HttpResponse(status=503)
    return HttpResponse(data, content_type="image/jpeg", headers={"Cache-Control": "public, max-age=3600"})
