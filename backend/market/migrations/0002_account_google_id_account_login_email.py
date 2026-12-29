from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("market", "0001_initial")]

    operations = [
        migrations.AddField(
            model_name="account", name="google_id",
            field=models.CharField(max_length=255, null=True, unique=True),
        ),
        migrations.AddField(
            model_name="account", name="login_email",
            field=models.EmailField(max_length=254, null=True, unique=True),
        ),
    ]
