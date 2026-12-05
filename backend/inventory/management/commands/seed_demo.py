from decimal import Decimal

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand
from django.db import transaction

from inventory.models import (AuditLog, Branch, Product, Profile, PurchaseOrder,
                              PurchaseOrderItem, StockTransfer, Supplier)

DEMO_PASSWORD = "Demo@Shield2026"

BRANCHES = [("RetailShield Lahore", "Lahore", "lahore"),
            ("RetailShield Karachi", "Karachi", "karachi"),
            ("RetailShield Islamabad", "Islamabad", "islamabad")]

PRODUCTS = [("RICE-5", "Basmati Rice 5kg", "1850"), ("ATTA-10", "Chakki Atta 10kg", "1450"),
            ("OIL-1", "Cooking Oil 1L", "620"), ("TEA-450", "Black Tea 450g", "980"),
            ("SUGAR-1", "Sugar 1kg", "160"), ("MILK-1", "UHT Milk 1L", "290")]
STOCK = {"lahore": [40, 25, 60, 18, 90, 4],
         "karachi": [12, 30, 5, 40, 75, 50],
         "islamabad": [22, 3, 35, 10, 60, 28]}

SUPPLIERS = [("Punjab Grains Traders", "042-35550001", "orders@punjabgrains.example"),
             ("Indus Foods Distribution", "021-34440002", "sales@indusfoods.example"),
             ("Margalla Dairy Supply", "051-22230003", "info@margalladairy.example")]


class Command(BaseCommand):
    help = "Load dummy demo data for 3 branches (safe to run more than once)."

    def make_user(self, username, role, branch):
        user, created = User.objects.get_or_create(username=username)
        if not user.email and not User.objects.filter(email__iexact=f"{username}@retailshield.example").exists():
            user.email = f"{username}@retailshield.example"
            user.save(update_fields=["email"])
        if created:
            user.set_password(DEMO_PASSWORD)
            user.save()
            Profile.objects.create(user=user, role=role, branch=branch)
            self.stdout.write(f"  user {username} ({role})")
        return user

    @transaction.atomic
    def handle(self, *args, **options):
        if not User.objects.filter(profile__role=Profile.SUPER_ADMIN).exists():
            self.make_user("superadmin", Profile.SUPER_ADMIN, None)

        branches = {}
        for name, city, key in BRANCHES:
            branch = Branch.objects.filter(name__iexact=name).first() or Branch.objects.create(name=name, city=city)
            branches[key] = branch
            self.make_user(f"{key}_admin", Profile.BRANCH_ADMIN, branch)
            self.make_user(f"{key}_staff", Profile.STAFF, branch)
            for (sku, pname, price), stock in zip(PRODUCTS, STOCK[key]):
                Product.objects.get_or_create(branch=branch, sku=sku,
                                              defaults={"name": pname, "price": Decimal(price), "stock": stock})

        for name, phone, email in SUPPLIERS:
            Supplier.objects.get_or_create(name=name, defaults={"phone": phone, "email": email})

        lahore, karachi, islamabad = branches["lahore"], branches["karachi"], branches["islamabad"]
        if not StockTransfer.objects.exists():
            StockTransfer.objects.create(
                product=Product.objects.get(branch=lahore, sku="OIL-1"), from_branch=lahore, to_branch=karachi,
                quantity=10, note="Karachi is low on cooking oil",
                requested_by=User.objects.get(username="lahore_admin"))
        if not PurchaseOrder.objects.exists():
            order = PurchaseOrder.objects.create(
                branch=islamabad, supplier=Supplier.objects.get(name="Punjab Grains Traders"),
                created_by=User.objects.get(username="islamabad_staff"))
            PurchaseOrderItem.objects.create(order=order, product=Product.objects.get(branch=islamabad, sku="ATTA-10"),
                                             quantity=30, unit_cost=Decimal("1300"))

        AuditLog.objects.create(username="system", action="DEMO_DATA_LOADED",
                                details="seed_demo: 3 branches, users, products, suppliers", ip_address="127.0.0.1")
        self.stdout.write(self.style.SUCCESS(f"Demo data ready. New users have password {DEMO_PASSWORD}"))
