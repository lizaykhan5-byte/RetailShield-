from django.contrib.auth.models import User
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from .audit import get_client_ip, log_action
from .backup import BackupError, create_backup, list_backups, restore_backup, verify_backup
from .models import AuditLog
from .permissions import is_super_admin


def only_super_admin(request, what):
    if not is_super_admin(request.user):
        log_action(request, "BACKUP_DENIED", f"Tried to {what} without permission")
        raise PermissionDenied("Only Super Admin can manage backups.")


@api_view(["GET"])
def backups(request):
    only_super_admin(request, "view backups")
    return Response(list_backups())


@api_view(["POST"])
def backup_now(request):
    only_super_admin(request, "create a backup")
    try:
        info = create_backup("manual")
    except (BackupError, OSError) as e:
        log_action(request, "BACKUP_FAILED", str(e))
        return Response({"detail": f"Backup failed: {e}"}, status=500)
    log_action(request, "BACKUP_CREATE", f"{info['filename']} ({info['size_kb']} KB, SHA-256 {info['sha256'][:12]}...)")
    return Response(info, status=201)


@api_view(["POST"])
def backup_verify(request):
    only_super_admin(request, "verify a backup")
    filename = request.data.get("filename", "")
    try:
        ok = verify_backup(filename)
    except BackupError as e:
        return Response({"detail": str(e)}, status=400)
    log_action(request, "BACKUP_VERIFY", f"{filename}: {'OK' if ok else 'CHECKSUM MISMATCH'}")
    return Response({"filename": filename, "verified": ok})


@api_view(["POST"])
def backup_restore(request):
    only_super_admin(request, "restore a backup")
    filename = request.data.get("filename", "")
    if request.data.get("confirm") != filename:
        return Response({"detail": "Type the backup file name exactly to confirm the restore."}, status=400)

    username = request.user.username
    user_id = request.user.id
    try:
        safety = restore_backup(filename)
    except (BackupError, OSError) as e:
        log_action(request, "RESTORE_FAILED", f"{filename}: {e}")
        return Response({"detail": str(e)}, status=400)

    user = User.objects.filter(id=user_id).first()
    AuditLog.objects.create(
        user=user,
        username=username,
        branch=None,
        action="RESTORE_COMPLETED",
        details=f"Restored {filename}. Safety copy of previous data: {safety}",
        ip_address=get_client_ip(request),
    )
    from .notify import on_audit
    on_audit("RESTORE_COMPLETED", f"Restored {filename}", username, get_client_ip(request))
    return Response({"detail": "Restore completed. Please log in again.", "safety_backup": safety})
