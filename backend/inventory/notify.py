import logging
from datetime import timedelta

from django.contrib.auth.models import User
from django.utils import timezone

from .models import Notification, Profile

log = logging.getLogger(__name__)
LOW_STOCK_LEVEL = 10


def notify(users, kind, title, message="", link="", skip=None, dedupe_minutes=0):
    try:
        since = timezone.now() - timedelta(minutes=dedupe_minutes)
        rows = []
        for user in users:
            if user is None or not user.is_active or (skip is not None and user.pk == skip.pk):
                continue
            if dedupe_minutes and Notification.objects.filter(user=user, title=title, is_read=False,
                                                              created_at__gte=since).exists():
                continue
            rows.append(Notification(user=user, kind=kind, title=title[:120], message=message[:255], link=link))
        Notification.objects.bulk_create(rows)
    except Exception:
        log.exception("Notification failed")


def super_admins():
    return User.objects.filter(is_active=True, profile__role=Profile.SUPER_ADMIN)


def branch_team(branch_id, admins_only=False):
    roles = [Profile.BRANCH_ADMIN] if admins_only else [Profile.BRANCH_ADMIN, Profile.STAFF]
    return User.objects.filter(is_active=True, profile__branch_id=branch_id, profile__role__in=roles)


SECURITY_ACTIONS = {"LOGIN_BLOCKED": "Account locked after failed logins",
                    "ACCOUNT_LOCKED": "Account locked after failed logins",
                    "LOGIN_RATE_LIMITED": "Too many login requests from one IP",
                    "PASSWORD_RESET_FAILED": "Bad password-reset link used"}
ACCOUNT_ACTIONS = {"BRANCH_CREATE": "New branch added", "USER_CREATE": "New user added",
                   "CUSTOMER_REGISTER": "New customer registered"}
BACKUP_ACTIONS = {"BACKUP_CREATE": "Backup completed", "BACKUP_FAILED": "Backup FAILED",
                  "RESTORE_COMPLETED": "Database restored", "RESTORE_FAILED": "Restore FAILED"}


def on_audit(action, details, username, ip, actor=None):
    if action in SECURITY_ACTIONS or action.endswith("_DENIED"):
        title = SECURITY_ACTIONS.get(action, "Access denied: " + action.replace("_DENIED", "").lower())
        notify(super_admins(), Notification.SECURITY, title, f"{username} from {ip}: {details}", "/security",
               dedupe_minutes=10)
    elif action in ACCOUNT_ACTIONS:
        notify(super_admins(), Notification.ACCOUNT, ACCOUNT_ACTIONS[action], f"{details} (by {username})",
               "/customers" if action == "CUSTOMER_REGISTER" else "/users", skip=actor)
    elif action in BACKUP_ACTIONS:
        notify(super_admins(), Notification.BACKUP, BACKUP_ACTIONS[action], details, "/backups")


def low_stock(product, before):
    if before >= LOW_STOCK_LEVEL > product.stock:
        notify(branch_team(product.branch_id), Notification.STOCK, f"Low stock: {product.name}",
               f"Only {product.stock} left in {product.branch.name}. Order more or ask for a transfer.", "/products")
