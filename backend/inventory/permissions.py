from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import BasePermission
from .models import Profile


def get_profile(user):
    try:
        return user.profile
    except Profile.DoesNotExist:
        raise PermissionDenied("Your account has no role or branch yet.")


def is_super_admin(user):
    return get_profile(user).role == Profile.SUPER_ADMIN


def is_customer(user):
    profile = getattr(user, "profile", None)
    return profile is not None and profile.role == Profile.CUSTOMER


class StaffOnly(BasePermission):
    message = "This page is for staff only."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and not is_customer(request.user))


class CustomerOnly(BasePermission):
    message = "This page is for customers only."

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and is_customer(request.user))
