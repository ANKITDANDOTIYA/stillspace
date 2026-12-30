import uuid

from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("market", "0003_payments")]
    operations = [
        migrations.AddField("session", "cover_image", models.CharField(blank=True, default="", max_length=100)),
        migrations.CreateModel(
            name="ImageAsset",
            fields=[
                ("id", models.UUIDField(default=uuid.uuid4, editable=False, primary_key=True, serialize=False)),
                ("purpose", models.CharField(choices=[("avatar", "Avatar"), ("cover", "Cover")], max_length=10)),
                ("storage", models.CharField(choices=[("database", "Database"), ("s3", "S3")], max_length=8)),
                ("content", models.BinaryField(editable=False, null=True)),
                ("created", models.DateTimeField(auto_now_add=True)),
                ("owner", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="images", to="market.account")),
            ],
        ),
    ]
