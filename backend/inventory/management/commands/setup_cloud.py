import os

from django.contrib.auth.models import User
from django.core.management import call_command
from django.core.management.base import BaseCommand

from inventory.models import AuditLog, Profile


class Command(BaseCommand):
    help = "Prepare the cloud database (demo data + Super Admin)"

    def handle(self, *args, **options):
        if os.environ.get("WIPE_ALL_DATA") == "yes" and not AuditLog.objects.filter(action="CLEAN_START").exists():
            call_command("clean_start", "--yes")
        elif not User.objects.exists():
            self.stdout.write("Empty database: loading demo data...")
            call_command("reset_demo", "--yes")
        else:
            self.stdout.write("Database already has data: nothing loaded.")

        username = os.environ.get("SUPERADMIN_USERNAME", "superadmin")
        password = os.environ.get("SUPERADMIN_PASSWORD")
        if not password:
            self.stdout.write("SUPERADMIN_PASSWORD is not set: no Super Admin created.")
            return
        user, created = User.objects.get_or_create(username=username, defaults={"first_name": "Super", "last_name": "Admin"})
        if created:
            user.set_password(password)
            user.save()
            Profile.objects.update_or_create(user=user, defaults={"role": Profile.SUPER_ADMIN, "branch": None})
            self.stdout.write(f"Super Admin '{username}' created.")
        else:
            self.stdout.write(f"Super Admin '{username}' already exists (password not changed).")
