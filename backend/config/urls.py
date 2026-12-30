from django.urls import path

from market import auth, email_auth, payments, storage, views

urlpatterns = [
    path("api/features/", views.features),
    path("api/auth/email/register/", email_auth.register),
    path("api/auth/email/login/", email_auth.email_login),
    path("api/auth/google/", auth.login, {"provider": "google"}),
    path("api/auth/google/callback/", auth.callback, {"provider": "google"}),
    path("api/auth/github/", auth.login),
    path("api/auth/github/callback/", auth.callback),
    path("api/auth/logout/", views.logout),
    path("api/me/", views.profile),
    path("api/me/avatar/", storage.upload),
    path("api/cover-images/", storage.cover_upload),
    path("api/images/<uuid:key>/", storage.image),
    path("api/avatars/<uuid:key>/", storage.avatar),
    path("api/payments/confirm/", payments.confirm),
    path("api/payments/webhook/", payments.webhook),
    path("api/creator/", views.become_creator),
    path("api/creator/dashboard/", views.creator_dashboard),
    path("api/sessions/", views.sessions),
    path("api/sessions/<int:pk>/", views.detail),
    path("api/bookings/", views.bookings),
]
