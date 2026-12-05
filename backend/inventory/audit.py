from contextvars import ContextVar

from .models import AuditLog

SELF_CHECK = ContextVar("self_check", default=False)


def get_client_ip(request):
    return request.META.get("REMOTE_ADDR")


def log_action(request, action, details="", user=None, username=None, branch=None):
    user = user or (request.user if request.user.is_authenticated else None)
    if branch is None and user is not None and hasattr(user, "profile"):
        branch = user.profile.branch
    if SELF_CHECK.get():
        details = "[self-check test] " + details
    row = AuditLog.objects.create(
        user=user,
        username=username or (user.username if user else "anonymous"),
        branch=branch,
        action=action,
        details=details,
        ip_address=get_client_ip(request),
    )
    if SELF_CHECK.get():
        return
    from .notify import on_audit
    on_audit(action, details, row.username, row.ip_address, actor=user)
