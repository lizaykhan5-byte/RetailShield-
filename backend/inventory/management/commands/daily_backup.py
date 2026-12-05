from django.core.management.base import BaseCommand

from inventory.backup import create_backup, daily_backup_exists_today
from inventory.models import AuditLog


class Command(BaseCommand):
    help = "Make today's automatic backup (skipped if it already exists)."

    def handle(self, *args, **options):
        if daily_backup_exists_today():
            self.stdout.write("Today's daily backup already exists. Nothing to do.")
            return
        try:
            info = create_backup("daily")
        except Exception as e:
            AuditLog.objects.create(username="system", action="BACKUP_FAILED",
                                    details=f"Automatic daily backup failed: {e}", ip_address="127.0.0.1")
            from inventory.notify import on_audit
            on_audit("BACKUP_FAILED", f"Automatic daily backup failed: {e}", "system", "127.0.0.1")
            raise
        AuditLog.objects.create(
            username="system",
            action="BACKUP_AUTO",
            details=f"Automatic daily backup {info['filename']} ({info['size_kb']} KB)",
            ip_address="127.0.0.1",
        )
        from inventory.notify import on_audit
        on_audit("BACKUP_CREATE", f"Automatic daily backup {info['filename']}", "system", "127.0.0.1")
        self.stdout.write(self.style.SUCCESS(f"Daily backup saved: {info['filename']}"))
