import random
from datetime import datetime, time, timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone
from rest_framework.authtoken.models import Token

from inventory.backup import create_backup, is_sqlite
from inventory.models import (Incident, Notification,
                              Address, AuditLog, Branch, CartItem, Category, Company, Customer, Order, OrderItem,
                              Payment, Product, Profile, PurchaseOrder, PurchaseOrderItem, Sale, StockMovement,
                              StockTransfer, Supplier)

DEMO_PASSWORD = "Demo@Shield2026"
SALES_DAYS = 28

BRANCHES = [("RetailShield Lahore", "Lahore", "lahore", 38),
            ("RetailShield Karachi", "Karachi", "karachi", 46),
            ("RetailShield Islamabad", "Islamabad", "islamabad", 27)]

STAFF = {
    "lahore": [("admin", Profile.BRANCH_ADMIN, "Usman", "Tariq"), ("staff", Profile.STAFF, "Ayesha", "Khan"),
               ("cashier", Profile.STAFF, "Bilal", "Ahmed")],
    "karachi": [("admin", Profile.BRANCH_ADMIN, "Sana", "Siddiqui"), ("staff", Profile.STAFF, "Hamza", "Qureshi"),
                ("cashier", Profile.STAFF, "Mehwish", "Ali")],
    "islamabad": [("admin", Profile.BRANCH_ADMIN, "Faisal", "Abbasi"), ("staff", Profile.STAFF, "Hira", "Raja"),
                  ("cashier", Profile.STAFF, "Zain", "Malik")],
}

PRODUCTS = [
    ("RICE-BAS-5", "Guard Super Basmati Rice 5kg", "2550", "2799", 3),
    ("ATTA-10", "Sunridge Chakki Atta 10kg", "1180", "1290", 5),
    ("OIL-DAL-5", "Dalda Cooking Oil 5L", "2780", "2980", 2),
    ("OIL-DAL-1", "Dalda Cooking Oil 1L", "545", "590", 5),
    ("SUGAR-1", "Sugar 1kg", "152", "165", 6),
    ("TEA-TAP-950", "Tapal Danedar Tea 950g", "1640", "1790", 3),
    ("TEA-LIP-190", "Lipton Yellow Label Tea 190g", "560", "620", 3),
    ("MILK-OLP-1", "Olpers Milk 1L", "330", "360", 7),
    ("MILK-NMP-1", "Nestle Milkpak 1L", "335", "365", 5),
    ("EGGS-12", "Farm Eggs (1 dozen)", "330", "360", 5),
    ("SALT-NAT-800", "National Iodized Salt 800g", "62", "75", 4),
    ("SPICE-SHN-BIR", "Shan Biryani Masala 50g", "125", "145", 4),
    ("KETCHUP-800", "National Tomato Ketchup 800g", "430", "480", 2),
    ("NOODLE-KNR", "Knorr Chicken Noodles 66g", "62", "70", 6),
    ("BISC-SOOPER", "Peek Freans Sooper Family Pack", "235", "260", 4),
    ("CHIPS-LAYS-M", "Lay's Masala Chips 60g", "88", "100", 6),
    ("COKE-1.5", "Coca-Cola 1.5L", "190", "220", 5),
    ("WATER-NPL-1.5", "Nestle Pure Life Water 1.5L", "95", "110", 6),
    ("SURF-EXL-1", "Surf Excel Washing Powder 1kg", "690", "760", 3),
    ("SOAP-LUX", "Lux Soap 98g", "130", "150", 4),
    ("SOAP-SFG", "Safeguard Soap 135g", "160", "185", 3),
    ("TPASTE-COL", "Colgate Toothpaste 150g", "340", "385", 3),
    ("SHAMPOO-HS", "Head & Shoulders Shampoo 360ml", "1190", "1320", 2),
    ("DIAPER-MFX-L", "Molfix Diapers Large (40)", "2350", "2599", 1),
]

CATEGORIES = [("Grocery", "Rice, flour, sugar, oil, salt and spices"),
              ("Tea & Dairy", "Tea, milk and eggs"),
              ("Snacks & Drinks", "Biscuits, chips, noodles, soft drinks and water"),
              ("Household", "Washing powder and cleaning"),
              ("Personal Care", "Soap, toothpaste, shampoo"),
              ("Baby Care", "Diapers and baby products")]
CATEGORY_OF = {"RICE": "Grocery", "ATTA": "Grocery", "OIL": "Grocery", "SUGAR": "Grocery", "SALT": "Grocery",
               "SPICE": "Grocery", "KETCHUP": "Grocery", "TEA": "Tea & Dairy", "MILK": "Tea & Dairy",
               "EGGS": "Tea & Dairy", "NOODLE": "Snacks & Drinks", "BISC": "Snacks & Drinks",
               "CHIPS": "Snacks & Drinks", "COKE": "Snacks & Drinks", "WATER": "Snacks & Drinks",
               "SURF": "Household", "SOAP": "Personal Care", "TPASTE": "Personal Care",
               "SHAMPOO": "Personal Care", "DIAPER": "Baby Care"}

BRANCH_DETAILS = {"lahore": ("12-B Main Boulevard, Gulberg III, Lahore", "042-35761234"),
                  "karachi": ("Plot 45, Shahrah-e-Faisal, Karachi", "021-34521234"),
                  "islamabad": ("Shop 7, Blue Area, Jinnah Avenue, Islamabad", "051-28761234")}

CUSTOMERS = [("ali_raza", "Ali", "Raza", "0300-1234567", "House 21, Street 4, Model Town", "Lahore"),
             ("fatima_noor", "Fatima", "Noor", "0321-2345678", "Flat 3B, Clifton Block 5", "Karachi"),
             ("hassan_khan", "Hassan", "Khan", "0333-3456789", "House 9, Street 12, F-10/2", "Islamabad"),
             ("zara_sheikh", "Zara", "Sheikh", "0345-4567890", "House 55, DHA Phase 5", "Lahore"),
             ("omar_farooq", "Omar", "Farooq", "0312-5678901", "House 140, Gulshan-e-Iqbal Block 13", "Karachi"),
             ("maryam_iqbal", "Maryam", "Iqbal", "0301-6789012", "House 3, Street 7, G-11/3", "Islamabad")]

SUPPLIERS = [("Lahore Grain Traders", "042-35550101", "orders@lahoregrain.example"),
             ("Indus Foods Distribution", "021-34440202", "sales@indusfoods.example"),
             ("Margalla Dairy Supply", "051-22230303", "info@margalladairy.example"),
             ("Sindh Beverages Co.", "021-35870404", "trade@sindhbev.example"),
             ("Punjab Home Care Wholesale", "042-37120505", "wholesale@punjabhomecare.example"),
             ("Capital Snacks & Spices", "051-28890606", "orders@capitalsnacks.example")]


class Command(BaseCommand):
    help = "Delete the old dummy data and load fresh realistic dummy data (makes a backup first)."

    def add_arguments(self, parser):
        parser.add_argument("--yes", action="store_true", help="do not ask 'type RESET to continue'")
        parser.add_argument("--seed", type=int, default=2026, help="random seed (same seed = same data)")

    def handle(self, *args, **options):
        self.stdout.write(self.style.WARNING(
            "This DELETES all products, sales, suppliers, transfers, purchase orders and old dummy users.\n"
            "Super Admins and audit logs are kept. A backup is made first."))
        if not options["yes"] and input("Type RESET to continue: ").strip() != "RESET":
            raise CommandError("Cancelled. Nothing was changed.")

        if is_sqlite():
            backup = create_backup("manual")
            self.stdout.write(f"1. Backup made: {backup['filename']}  (restore it on the Backups page to undo)")
        else:
            self.stdout.write("1. Cloud database (PostgreSQL): no file backup, Neon keeps automatic backups")
            backup = {"filename": "none (cloud database: Neon keeps automatic backups)"}

        rnd = random.Random(options["seed"])
        with transaction.atomic():
            removed = self.wipe()
            branches = self.make_branches()
            users = self.make_users(branches)
            products = self.make_products(branches, rnd)
            suppliers = [Supplier.objects.create(name=n, phone=p, email=e) for n, p, e in SUPPLIERS]
            self.make_transfers_and_orders(branches, users, products, suppliers)
            sales = self.make_sales(branches, users, products, rnd)
            online = self.make_online_orders(branches, users, products, rnd)
            self.make_incidents(branches)
            AuditLog.objects.create(
                username="system", action="DEMO_DATA_RESET", ip_address="127.0.0.1",
                details=(f"reset_demo: removed {removed}; loaded {len(PRODUCTS)} products x 3 branches, "
                         f"{len(SUPPLIERS)} suppliers, {sales} sales ({SALES_DAYS} days), {online} online orders. "
                         f"Backup: {backup['filename']}"))

        self.stdout.write(self.style.SUCCESS("\nDone! Fresh demo data is ready."))
        self.stdout.write(f"Log in with your own Super Admin account, or these demo users (password {DEMO_PASSWORD}):")
        for key in STAFF:
            self.stdout.write("   " + ", ".join(f"{key}_{end}" for end, *_ in STAFF[key]))
        self.stdout.write("   customers: " + ", ".join(c[0] for c in CUSTOMERS))

    def wipe(self):
        counts = {
            "notifications": Notification.objects.all().delete()[0],
            "payments": Payment.objects.all().delete()[0],
            "online orders": Order.objects.all().delete()[0],
            "cart items": CartItem.objects.all().delete()[0],
            "sales": Sale.objects.all().delete()[0],
            "purchase orders": PurchaseOrder.objects.all().delete()[0],
            "transfers": StockTransfer.objects.all().delete()[0],
            "products": Product.objects.all().delete()[0],
            "suppliers": Supplier.objects.all().delete()[0],
            "categories": Category.objects.all().delete()[0],
            "addresses": Address.objects.all().delete()[0],
        }
        deleted, deactivated = [], []
        for user in User.objects.exclude(profile__role=Profile.SUPER_ADMIN).exclude(is_superuser=True):
            Token.objects.filter(user=user).delete()
            if AuditLog.objects.filter(user=user).exists():
                user.is_active = False
                user.save(update_fields=["is_active"])
                deactivated.append(user.username)
            else:
                deleted.append(user.username)
                user.delete()
        self.stdout.write(f"2. Deleted: " + ", ".join(f"{n} {k}" for k, n in counts.items()))
        self.stdout.write(f"   Users deleted: {', '.join(deleted) or 'none'}")
        self.stdout.write(f"   Users with audit history (deactivated, not deleted): {', '.join(deactivated) or 'none'}")
        return ", ".join(f"{n} {k}" for k, n in counts.items()) + f", {len(deleted)} users"

    def make_branches(self):
        company = Company.objects.first() or Company(name="RetailShield AI")
        company.legal_name, company.registration_no = "RetailShield AI (Pvt) Ltd", "0123456-7"
        company.email, company.phone = "info@retailshield.example", "042-111-000-111"
        company.address, company.website = "Head office: 12-B Main Boulevard, Gulberg III, Lahore", "retailshield.example"
        company.save()
        branches = {}
        for name, city, key, _ in BRANCHES:
            branch = Branch.objects.filter(name__iexact=name).first()
            if branch:
                branch.name, branch.city = name, city
                branch.save()
            else:
                branch = Branch.objects.create(name=name, city=city)
            branch.address, branch.phone = BRANCH_DETAILS[key]
            branch.is_active = True
            branch.company = Company.objects.first()
            branch.save()
            branches[key] = branch
        others = Branch.objects.exclude(id__in=[b.id for b in branches.values()])
        if others:
            self.stdout.write(f"   Kept other branches (now empty): {', '.join(b.name for b in others)}")
        self.stdout.write("3. Branches: " + ", ".join(b.name for b in branches.values()))
        return branches

    def make_users(self, branches):
        users = {}
        for key, people in STAFF.items():
            for end, role, first, last in people:
                username = f"{key}_{end}"
                user = User.objects.filter(username=username).first() or User(username=username)
                user.first_name, user.last_name = first, last
                user.email = f"{username}@retailshield.example"
                user.is_active = True
                user.set_password(DEMO_PASSWORD)
                user.save()
                Profile.objects.update_or_create(user=user, defaults={"role": role, "branch": branches[key]})
                users[username] = user
        self.stdout.write(f"   Demo users ready: {len(users)}")
        for username, first, last, phone, line, city in CUSTOMERS:
            user = User.objects.filter(username=username).first() or User(username=username)
            user.first_name, user.last_name, user.email = first, last, f"{username}@customer.example"
            user.is_active = True
            user.set_password(DEMO_PASSWORD)
            user.save()
            Profile.objects.update_or_create(user=user, defaults={"role": Profile.CUSTOMER, "branch": None})
            customer, _ = Customer.objects.update_or_create(user=user, defaults={"phone": phone})
            Address.objects.create(customer=customer, label="Home", line=line, city=city, phone=phone, is_default=True)
            users[username] = user
        self.stdout.write(f"   Demo customers ready: {len(CUSTOMERS)}")
        return users

    def make_products(self, branches, rnd):
        categories = {name: Category.objects.create(name=name, description=text) for name, text in CATEGORIES}
        products = {}
        for key, branch in branches.items():
            low = set(rnd.sample(range(len(PRODUCTS)), 2))
            for i, (sku, name, cost, price, popular) in enumerate(PRODUCTS):
                stock = rnd.randint(2, 8) if i in low else rnd.randint(20, 60) + popular * rnd.randint(5, 15)
                category = categories[CATEGORY_OF[sku.split("-")[0]]]
                products[(key, sku)] = Product.objects.create(
                    branch=branch, sku=sku, name=name, cost_price=Decimal(cost), price=Decimal(price), stock=stock,
                    category=category, description=f"{name}. {category.description}.")
        StockMovement.objects.bulk_create(
            StockMovement(product=p, branch_id=p.branch_id, kind=StockMovement.OPENING, change=p.stock,
                          balance_after=p.stock, note="Demo data") for p in products.values())
        self.stdout.write(f"4. Products: {len(PRODUCTS)} in each branch (PKR cost and sale prices)")
        return products

    def make_transfers_and_orders(self, branches, users, products, suppliers):
        now = timezone.now()
        t1 = StockTransfer.objects.create(
            product=products[("lahore", "OIL-DAL-1")], from_branch=branches["lahore"], to_branch=branches["karachi"],
            quantity=24, note="Karachi is running low on 1L oil", requested_by=users["lahore_admin"])
        t2 = StockTransfer.objects.create(
            product=products[("karachi", "COKE-1.5")], from_branch=branches["karachi"], to_branch=branches["islamabad"],
            quantity=36, note="Weekend demand in Islamabad", requested_by=users["karachi_staff"],
            status=StockTransfer.RECEIVED, handled_by=users["islamabad_admin"], handled_at=now - timedelta(days=3))
        StockTransfer.objects.filter(id=t2.id).update(created_at=now - timedelta(days=4))
        StockTransfer.objects.filter(id=t1.id).update(created_at=now - timedelta(hours=5))

        plans = [("lahore", 0, PurchaseOrder.RECEIVED, [("ATTA-10", 60), ("RICE-BAS-5", 25)]),
                 ("karachi", 3, PurchaseOrder.APPROVED, [("COKE-1.5", 96), ("WATER-NPL-1.5", 120)]),
                 ("islamabad", 2, PurchaseOrder.DRAFT, [("MILK-OLP-1", 72), ("MILK-NMP-1", 48)]),
                 ("lahore", 4, PurchaseOrder.DRAFT, [("SURF-EXL-1", 30), ("SOAP-LUX", 72)])]
        for key, supplier, status, items in plans:
            order = PurchaseOrder.objects.create(
                branch=branches[key], supplier=suppliers[supplier], status=status,
                created_by=users[f"{key}_staff"],
                approved_by=users[f"{key}_admin"] if status != PurchaseOrder.DRAFT else None)
            for sku, qty in items:
                product = products[(key, sku)]
                PurchaseOrderItem.objects.create(order=order, product=product, quantity=qty, unit_cost=product.cost_price)
        self.stdout.write("5. Suppliers: 6, transfers: 2, purchase orders: 4")

    def make_sales(self, branches, users, products, rnd):
        tz = timezone.get_current_timezone()
        today = timezone.localdate()
        now = timezone.now()
        rows = []
        for name, city, key, per_day in BRANCHES:
            sellers = [users[f"{key}_cashier"], users[f"{key}_cashier"], users[f"{key}_staff"]]
            weights = [p[4] for p in PRODUCTS]
            for back in range(SALES_DAYS - 1, -1, -1):
                day = today - timedelta(days=back)
                busy = 1.35 if day.weekday() >= 5 else 1.0
                for _ in range(int(per_day * busy * rnd.uniform(0.8, 1.2))):
                    sku, _, cost, price, popular = rnd.choices(PRODUCTS, weights=weights)[0]
                    when = timezone.make_aware(datetime.combine(day, time(rnd.randint(9, 21), rnd.randint(0, 59))), tz)
                    if when > now:
                        continue
                    qty = rnd.choices([1, 2, 3, 4, 6], weights=[50, 25, 12, 8, 5])[0]
                    rows.append(Sale(branch=branches[key], product=products[(key, sku)], quantity=qty,
                                     unit_price=Decimal(price), unit_cost=Decimal(cost),
                                     sold_by=rnd.choice(sellers), created_at=when))
        Sale.objects.bulk_create(rows, batch_size=500)
        revenue = sum(r.quantity * r.unit_price for r in rows)
        self.stdout.write(f"6. Sales history: {len(rows)} sales over {SALES_DAYS} days, revenue Rs {revenue:,.0f}")
        return len(rows)

    def make_online_orders(self, branches, users, products, rnd):
        from inventory.shop_views import delivery_fee, new_reference
        city_branch = {city: key for _, city, key, _ in BRANCHES}
        plans = [(9, Order.DELIVERED, Order.COD), (6, Order.DELIVERED, Order.CARD_DEMO), (3, Order.SHIPPED, Order.BANK),
                 (2, Order.CANCELLED, Order.CARD_DEMO), (1, Order.CONFIRMED, Order.COD), (0, Order.PENDING, Order.COD)]
        skus = [p[0] for p in PRODUCTS]
        now = timezone.now()
        count = 0
        for n, (username, *_rest, line, city) in enumerate(CUSTOMERS):
            customer = Customer.objects.get(user=users[username])
            key = city_branch[city]
            branch = branches[key]
            for days, status, method in rnd.sample(plans, 3) if n else plans[:3] + plans[4:5]:
                when = now - timedelta(days=days, hours=rnd.randint(1, 8))
                picked = [(products[(key, sku)], rnd.randint(1, 3)) for sku in rnd.sample(skus, rnd.randint(2, 4))]
                subtotal = sum(p.price * q for p, q in picked)
                fee = delivery_fee(subtotal)
                order = Order.objects.create(
                    customer=customer, branch=branch, status=status, payment_method=method, delivery_address=line,
                    delivery_city=city, phone=customer.phone, subtotal=subtotal, delivery_fee=fee, total=subtotal + fee,
                    created_at=when, cancel_reason="Cancelled by customer" if status == Order.CANCELLED else "",
                    handled_by=users[f"{key}_staff"] if status not in (Order.PENDING, Order.CANCELLED) else None)
                number = f"ORD-{order.id:05d}"
                for product, qty in picked:
                    OrderItem.objects.create(order=order, product=product, product_name=product.name, quantity=qty,
                                             unit_price=product.price, unit_cost=product.cost_price)
                    if status != Order.CANCELLED:
                        product.stock -= qty
                        product.save(update_fields=["stock"])
                        StockMovement.objects.create(product=product, branch=branch, kind=StockMovement.ORDER,
                                                     change=-qty, balance_after=product.stock, note=number,
                                                     user=users[username], created_at=when)
                paid = method == Order.CARD_DEMO or (status == Order.DELIVERED) or \
                    (method == Order.BANK and status == Order.SHIPPED)
                Payment.objects.create(order=order, method=method, amount=order.total, reference=new_reference(),
                                       status=Payment.PAID if paid else (Payment.FAILED if status == Order.CANCELLED
                                                                          else Payment.PENDING),
                                       note="Demo data", created_at=when,
                                       recorded_by=users[f"{key}_staff"] if paid and method != Order.CARD_DEMO else None)
                if status == Order.CANCELLED and paid:
                    Payment.objects.create(order=order, kind=Payment.REFUND, method=method, amount=order.total,
                                           status=Payment.REFUNDED, reference=new_reference(),
                                           note="Automatic refund: Cancelled by customer", created_at=when + timedelta(hours=2))
                count += 1
        self.stdout.write(f"7. Online orders: {count} from {len(CUSTOMERS)} demo customers, with payments")
        return count

    def make_incidents(self, branches):
        if Incident.objects.exists():
            return
        now = timezone.now()
        Incident.objects.create(
            title="Password guessing on karachi_staff", severity=Incident.MEDIUM, status=Incident.RESOLVED,
            branch=branches["karachi"], created_at=now - timedelta(days=5), resolved_at=now - timedelta(days=5, hours=-2),
            description="12 failed logins in 3 minutes from one IP address. The account was locked automatically "
                        "after 5 tries (LOGIN_BLOCKED in the audit log).",
            action_taken="Checked the logs, reset the staff password, unlocked the account. No data was changed.")
        Incident.objects.create(
            title="Insider changed prices in Islamabad (attack demo)", severity=Incident.HIGH, status=Incident.OPEN,
            branch=branches["islamabad"], created_at=now - timedelta(hours=6),
            description="During the attack test, an admin account set stock to 0 and price to Rs 1 for several products. "
                        "PRODUCT_UPDATE rows in the audit log show the user and IP address.",
            action_taken="Plan: block the account, restore the last verified backup, check the logs again.")
        self.stdout.write("8. Security incidents: 2 examples")
