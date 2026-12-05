from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import Q
from rest_framework.authtoken.models import Token

from inventory.backup import create_backup, is_sqlite
from inventory.models import (Address, AuditLog, CartItem, Customer, Incident, Notification, Order, Payment, Profile,
                              PurchaseOrder, Sale, SecurityTest, StockMovement, StockTransfer, Supplier)


class Command(BaseCommand):
    help = "Delete dummy users and records; keep Super Admin, branches and products"

    def add_arguments(self, parser):
        parser.add_argument("--yes", action="store_true", help="do not ask 'type CLEAN to continue'")

    def handle(self, *args, **options):
        admins = User.objects.filter(Q(profile__role=Profile.SUPER_ADMIN) | Q(is_superuser=True))
        keep = list(admins.values_list("username", flat=True))
        if not keep:
            raise CommandError("No Super Admin found. Nothing was changed (you would lock yourself out).")
        self.stdout.write(self.style.WARNING(
            "This DELETES all users (except Super Admin), customers, sales, orders and other records.\n"
            f"Kept: {', '.join(keep)}, branches, products, categories and audit logs."))
        if not options["yes"] and input("Type CLEAN to continue: ").strip() != "CLEAN":
            raise CommandError("Cancelled. Nothing was changed.")

        if is_sqlite():
            backup = create_backup("manual")
            self.stdout.write(f"Backup made: {backup['filename']} (restore it on the Backups page to undo)")

        with transaction.atomic():
            counts = {}
            for label, model in [("notifications", Notification), ("payments", Payment), ("online orders", Order),
                                 ("cart items", CartItem), ("addresses", Address), ("sales", Sale),
                                 ("purchase orders", PurchaseOrder), ("transfers", StockTransfer),
                                 ("stock history rows", StockMovement), ("suppliers", Supplier),
                                 ("incidents", Incident), ("security tests", SecurityTest), ("customers", Customer)]:
                counts[label] = model.objects.all().delete()[0]
            deleted, deactivated = [], []
            for user in User.objects.exclude(id__in=admins.values("id")):
                Token.objects.filter(user=user).delete()
                if AuditLog.objects.filter(user=user).exists():
                    user.is_active = False
                    user.save(update_fields=["is_active"])
                    deactivated.append(user.username)
                else:
                    deleted.append(user.username)
                    user.delete()
            Token.objects.all().delete()
            AuditLog.objects.create(
                username="system", action="CLEAN_START", ip_address="127.0.0.1",
                details=f"Clean start: deleted {len(deleted)} users, deactivated {len(deactivated)}; "
                        + ", ".join(f"{n} {k}" for k, n in counts.items()) + ". Branches and products kept.")

        self.stdout.write("Deleted: " + ", ".join(f"{n} {k}" for k, n in counts.items()))
        self.stdout.write(f"Users deleted: {', '.join(deleted) or 'none'}")
        self.stdout.write(f"Users switched off (they are in the audit log): {', '.join(deactivated) or 'none'}")
        self.stdout.write(self.style.SUCCESS(f"Done! Kept: {', '.join(keep)}, branches and products. "
                                             "Now add your own users and customers."))
