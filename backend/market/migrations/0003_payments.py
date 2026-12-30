from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("market", "0002_account_google_id_account_login_email")]
    operations = [
        migrations.AddField("session", "price_cents", models.PositiveIntegerField(default=0)),
        migrations.AddField("booking", "checkout_id", models.CharField(max_length=255, unique=True, null=True)),
    ]
