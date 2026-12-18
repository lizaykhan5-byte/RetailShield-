from django.conf import settings
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import permissions
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from . import lockout
from .audit import get_client_ip, log_action
from .serializers import ProfileSerializer


def check_new_password(password, user):
    try:
        validate_password(password, user)
    except DjangoValidationError as e:
        raise ValidationError({"new_password": e.messages})


@api_view(["PATCH"])
@permission_classes([permissions.IsAuthenticated])
def update_profile(request):
    data = ProfileSerializer(request.user, data=request.data, partial=True)
    data.is_valid(raise_exception=True)
    data.save()
    log_action(request, "PROFILE_UPDATE", f"Name/email updated (email: {request.user.email or '-'})")
    return Response(data.data)


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def change_password(request):
    old = request.data.get("old_password") or ""
    new = request.data.get("new_password") or ""
    if not request.user.check_password(old):
        log_action(request, "PASSWORD_CHANGE_FAILED", "Old password was wrong")
        return Response({"detail": "Your current password is not correct."}, status=400)
    check_new_password(new, request.user)
    request.user.set_password(new)
    request.user.save()
    Token.objects.filter(user=request.user).delete()
    token = Token.objects.create(user=request.user)
    log_action(request, "PASSWORD_CHANGE", "Password changed by the user")
    return Response({"detail": "Password changed.", "token": token.key})


class PasswordResetThrottle(AnonRateThrottle):
    scope = "password_reset"


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@throttle_classes([PasswordResetThrottle])
def password_reset_request(request):
    if lockout.ip_block(get_client_ip(request)):
        return Response({"detail": lockout.blocked_response_text()}, status=403)
    email = (request.data.get("email") or "").strip()
    answer = {"detail": "If this email belongs to an account, a reset link has been sent. It is valid for 30 minutes."}
    if not email:
        return Response({"detail": "Please type your email."}, status=400)

    user = User.objects.filter(email__iexact=email, is_active=True).first()
    if user is None:
        log_action(request, "PASSWORD_RESET_REQUEST", f"No active account for {email[:100]}", username="anonymous")
        return Response(answer)

    uid = urlsafe_base64_encode(force_bytes(user.pk))
    token = default_token_generator.make_token(user)
    link = f"{settings.FRONTEND_URL}/reset/{uid}/{token}"
    minutes = settings.PASSWORD_RESET_TIMEOUT // 60
    send_mail(
        subject="RetailShield: reset your password",
        message=(
            f"Hello {user.first_name or user.username},\n\n"
            "Someone asked to reset the password of your\n"
            f"RetailShield account: {user.username}\n\n"
            f"Open this link to choose a new password.\n"
            f"It works ONE time and expires in {minutes} minutes:\n\n"
            f"{link}\n\n"
            "If you did not ask for this, ignore this email.\n"
            "Your password stays the same.\n\n"
            "RetailShield Security\n"
        ),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[user.email],
    )
    log_action(request, "PASSWORD_RESET_REQUEST", f"Reset link emailed to {user.email}", user=user)
    return Response(answer)


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
@throttle_classes([PasswordResetThrottle])
def password_reset_confirm(request):
    uid = request.data.get("uid") or ""
    token = request.data.get("token") or ""
    new = request.data.get("new_password") or ""
    try:
        user = User.objects.get(pk=force_str(urlsafe_base64_decode(uid)), is_active=True)
    except (User.DoesNotExist, ValueError, TypeError, OverflowError):
        user = None
    if user is None or not default_token_generator.check_token(user, token):
        log_action(request, "PASSWORD_RESET_FAILED", "Invalid or expired reset link", user=user,
                   username=user.username if user else "anonymous")
        return Response({"detail": "This reset link is invalid or has expired. Please ask for a new one."}, status=400)

    check_new_password(new, user)
    user.set_password(new)
    user.save()
    Token.objects.filter(user=user).delete()
    log_action(request, "PASSWORD_RESET_DONE", "Password set using the email link", user=user)
    return Response({"detail": "Your password has been changed. You can log in now."})
