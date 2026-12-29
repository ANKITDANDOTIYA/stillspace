import os
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from market.models import Account, Session

DEMO = [
    ("Morning Flow Yoga", "Yoga", "Ananya Rao", 60,
     "Ease into your morning with gentle stretches and flowing poses. Bring a yoga mat and a little space to move. Beginners are welcome."),
    ("Healing Sound Bath", "Sound healing", "Maya Sen", 45,
     "Settle into the sounds of singing bowls and chimes. Find a comfortable place to lie down and use headphones for a richer listening experience."),
    ("Sunrise Meditation", "Meditation", "Rohan Mehta", 30,
     "Start your day with a guided practice in stillness. We will explore breath awareness and finish with a few minutes of quiet reflection."),
    ("Mindful Journaling", "Mindfulness", "Kavya Shah", 45,
     "Take a break with gentle writing prompts. Bring a notebook and a pen for a guided exploration of gratitude and intention."),
    ("Breathwork for Balance", "Breathwork", "Meera Nair", 30,
     "Explore a series of slow, comfortable breathing practices. Sit somewhere quiet and follow along at your own pace."),
    ("Restorative Yoga", "Yoga", "Ishaan Roy", 60,
     "Unwind in supported poses with a blanket or cushion. This slow practice includes a guided relaxation to close the session."),
]


class Command(BaseCommand):
    @transaction.atomic
    def handle(self, *args, **options):
        if os.getenv("SEED_DEMO", "true").lower() != "true":
            return
        now = timezone.now()
        for index, (title, category, name, minutes, description) in enumerate(DEMO, 1):
            creator, _ = Account.objects.get_or_create(username=f"demo-{index}", defaults={
                "name": name, "role": "creator", "is_active": False,
            })
            if Session.objects.filter(creator=creator, start__gt=now, cancelled=False).exists():
                continue
            start = (now + timedelta(days=index)).replace(hour=3 + index * 2, minute=30, second=0, microsecond=0)
            Session.objects.create(creator=creator, title=title, description=description,
                                   category=category, minutes=minutes, cover=index,
                                   capacity=12 + index * 2, start=start)
