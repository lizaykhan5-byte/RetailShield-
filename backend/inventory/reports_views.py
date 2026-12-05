from datetime import timedelta
from decimal import Decimal

from django.contrib.auth.models import User
from django.db.models import Count, DecimalField, ExpressionWrapper, F, Q, Sum
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.response import Response

from .audit import log_action
from .backup import list_backups
from .models import (AuditLog, Branch, Customer, Order, Payment, Product, Profile, Sale, StockMovement,
                     StockTransfer)
from .permissions import get_profile

D = DecimalField(max_digits=14, decimal_places=2)
REPORTS = {
    "sales": ("Sales report", "all"), "products": ("Product report", "all"), "inventory": ("Inventory report", "all"),
    "orders": ("Online order report", "all"), "payments": ("Payment report", "all"),
    "transfers": ("Transfer report", "all"), "branches": ("Branch report", "all"),
    "customers": ("Customer report", "admin"), "users": ("User report", "admin"),
    "logs": ("Audit log report", "super"), "backups": ("Backup history report", "super"),
}


def col(key, label, kind="text"):
    return {"key": key, "label": label, "type": kind}


@api_view(["GET"])
def report_list(request):
    role = get_profile(request.user).role
    allowed = {"all"} | ({"admin"} if role in (Profile.SUPER_ADMIN, Profile.BRANCH_ADMIN) else set()) | \
        ({"super"} if role == Profile.SUPER_ADMIN else set())
    return Response([{"name": k, "title": t} for k, (t, who) in REPORTS.items() if who in allowed])


@api_view(["GET"])
def report(request, name):
    if name not in REPORTS:
        raise NotFound("No such report.")
    profile = get_profile(request.user)
    title, who = REPORTS[name]
    is_super = profile.role == Profile.SUPER_ADMIN
    if (who == "super" and not is_super) or (who == "admin" and profile.role not in (Profile.SUPER_ADMIN, Profile.BRANCH_ADMIN)):
        log_action(request, "REPORT_DENIED", f"Tried to open the {title}")
        raise PermissionDenied("You can't open this report.")
    try:
        days = min(max(int(request.query_params.get("days", 30)), 1), 366)
    except ValueError:
        days = 30
    since = timezone.now() - timedelta(days=days)
    branch = None if is_super else profile.branch_id
    columns, rows, summary = BUILDERS[name](branch, since)
    log_action(request, "REPORT_VIEW", f"{title}, last {days} days")
    return Response({"name": name, "title": title, "days": days,
                     "scope": "All branches" if branch is None else profile.branch.name,
                     "generated_at": timezone.now(), "columns": columns, "rows": rows, "summary": summary})


def mine(qs, branch, field="branch_id"):
    return qs if branch is None else qs.filter(**{field: branch})


def sales_report(branch, since):
    revenue = ExpressionWrapper(F("quantity") * F("unit_price"), output_field=D)
    profit = ExpressionWrapper(F("quantity") * (F("unit_price") - F("unit_cost")), output_field=D)
    rows = (mine(Sale.objects.filter(created_at__gte=since), branch)
            .values("created_at__date", "branch__name")
            .annotate(count=Count("id"), units=Sum("quantity"), revenue=Sum(revenue), profit=Sum(profit))
            .order_by("-created_at__date", "branch__name"))
    data = [{"date": r["created_at__date"], "branch": r["branch__name"], "count": r["count"], "units": r["units"],
             "revenue": r["revenue"], "profit": r["profit"]} for r in rows]
    total = sum((r["revenue"] for r in data), Decimal(0))
    gain = sum((r["profit"] for r in data), Decimal(0))
    return ([col("date", "Date", "date"), col("branch", "Branch"), col("count", "Sales", "number"),
             col("units", "Units", "number"), col("revenue", "Revenue", "money"), col("profit", "Profit", "money")],
            data, [{"label": "Revenue", "value": total, "type": "money"}, {"label": "Profit", "value": gain, "type": "money"},
                   {"label": "Margin", "value": f"{(gain / total * 100 if total else 0):.1f}%"},
                   {"label": "Sales", "value": sum(r["count"] for r in data)}])


def products_report(branch, since):
    qs = mine(Product.objects.select_related("branch", "category"), branch).annotate(
        sold=Sum("sales__quantity", filter=Q(sales__created_at__gte=since))).order_by("branch__name", "name")
    data = [{"sku": p.sku, "name": p.name, "category": p.category.name if p.category else "", "branch": p.branch.name,
             "stock": p.stock, "cost": p.cost_price, "price": p.price, "value": p.stock * p.price,
             "sold": p.sold or 0, "online": "Yes" if p.is_active else "No"} for p in qs]
    return ([col("sku", "SKU"), col("name", "Product"), col("category", "Category"), col("branch", "Branch"),
             col("stock", "Stock", "number"), col("cost", "Cost", "money"), col("price", "Price", "money"),
             col("value", "Stock value", "money"), col("sold", "Sold in period", "number"), col("online", "In shop")],
            data, [{"label": "Products", "value": len(data)},
                   {"label": "Stock value", "value": sum((r["value"] for r in data), Decimal(0)), "type": "money"},
                   {"label": "Low stock (<10)", "value": sum(r["stock"] < 10 for r in data)}])


def inventory_report(branch, since):
    qs = mine(StockMovement.objects.select_related("product", "branch", "user").filter(created_at__gte=since), branch)[:3000]
    data = [{"date": m.created_at, "branch": m.branch.name, "product": m.product.name, "kind": m.get_kind_display(),
             "change": m.change, "balance": m.balance_after, "note": m.note, "user": m.user.username if m.user else ""}
            for m in qs]
    return ([col("date", "Date", "date"), col("branch", "Branch"), col("product", "Product"), col("kind", "Type"),
             col("change", "Change", "number"), col("balance", "Balance after", "number"), col("note", "Note"),
             col("user", "By")],
            data, [{"label": "Movements", "value": len(data)},
                   {"label": "Units in", "value": sum(r["change"] for r in data if r["change"] > 0)},
                   {"label": "Units out", "value": -sum(r["change"] for r in data if r["change"] < 0)}])


def orders_report(branch, since):
    qs = mine(Order.objects.select_related("branch", "customer__user").prefetch_related("items")
              .filter(created_at__gte=since), branch)
    data = [{"number": o.number, "date": o.created_at, "branch": o.branch.name, "customer": o.customer.user.username,
             "city": o.delivery_city, "items": sum(i.quantity for i in o.items.all()), "status": o.get_status_display(),
             "method": o.get_payment_method_display(), "total": o.total} for o in qs]
    live = [r for r in data if r["status"] != "Cancelled"]
    return ([col("number", "Order"), col("date", "Date", "date"), col("branch", "Branch"), col("customer", "Customer"),
             col("city", "City"), col("items", "Items", "number"), col("status", "Status"), col("method", "Payment"),
             col("total", "Total", "money")],
            data, [{"label": "Orders", "value": len(data)},
                   {"label": "Order value", "value": sum((r["total"] for r in live), Decimal(0)), "type": "money"},
                   {"label": "Delivered", "value": sum(r["status"] == "Delivered" for r in data)},
                   {"label": "Cancelled", "value": len(data) - len(live)}])


def payments_report(branch, since):
    qs = mine(Payment.objects.select_related("order__branch", "recorded_by").filter(created_at__gte=since),
              branch, "order__branch_id")
    data = [{"reference": p.reference, "date": p.created_at, "order": p.order.number, "branch": p.order.branch.name,
             "kind": p.get_kind_display(), "method": p.get_method_display(), "status": p.get_status_display(),
             "amount": -p.amount if p.kind == Payment.REFUND else p.amount,
             "by": p.recorded_by.username if p.recorded_by else ""} for p in qs]
    received = sum((p.amount for p in qs if p.kind == Payment.PAYMENT and p.status == Payment.PAID), Decimal(0))
    refunded = sum((p.amount for p in qs if p.kind == Payment.REFUND), Decimal(0))
    return ([col("reference", "Reference"), col("date", "Date", "date"), col("order", "Order"), col("branch", "Branch"),
             col("kind", "Type"), col("method", "Method"), col("status", "Status"), col("amount", "Amount", "money"),
             col("by", "Recorded by")],
            data, [{"label": "Received", "value": received, "type": "money"},
                   {"label": "Refunded", "value": refunded, "type": "money"},
                   {"label": "Net", "value": received - refunded, "type": "money"}])


def transfers_report(branch, since):
    qs = StockTransfer.objects.select_related("product", "from_branch", "to_branch", "requested_by", "handled_by") \
        .filter(created_at__gte=since)
    if branch is not None:
        qs = qs.filter(Q(from_branch_id=branch) | Q(to_branch_id=branch))
    data = [{"id": f"#{t.id}", "date": t.created_at, "product": t.product.name, "qty": t.quantity,
             "from": t.from_branch.name, "to": t.to_branch.name, "status": t.get_status_display(),
             "requested": t.requested_by.username if t.requested_by else "",
             "handled": t.handled_by.username if t.handled_by else ""} for t in qs]
    return ([col("id", "Transfer"), col("date", "Date", "date"), col("product", "Product"), col("qty", "Qty", "number"),
             col("from", "From"), col("to", "To"), col("status", "Status"), col("requested", "Requested by"),
             col("handled", "Handled by")],
            data, [{"label": "Transfers", "value": len(data)},
                   {"label": "Received", "value": sum(r["status"] == "Received" for r in data)},
                   {"label": "Pending", "value": sum(r["status"] == "Pending" for r in data)}])


def branches_report(branch, since):
    revenue = ExpressionWrapper(F("quantity") * F("unit_price"), output_field=D)
    data = []
    for b in mine(Branch.objects.all(), branch, "id").order_by("name"):
        stock = Product.objects.filter(branch=b).aggregate(
            n=Count("id"), value=Sum(ExpressionWrapper(F("stock") * F("price"), output_field=D)))
        data.append({
            "branch": b.name, "city": b.city, "status": "Open" if b.is_active else "Closed",
            "staff": User.objects.filter(is_active=True, profile__branch=b).count(), "products": stock["n"],
            "stock_value": stock["value"] or 0,
            "sales": Sale.objects.filter(branch=b, created_at__gte=since).aggregate(v=Sum(revenue))["v"] or 0,
            "online": Order.objects.filter(branch=b, created_at__gte=since).exclude(status=Order.CANCELLED)
            .aggregate(v=Sum("total"))["v"] or 0,
        })
    return ([col("branch", "Branch"), col("city", "City"), col("status", "Status"), col("staff", "Users", "number"),
             col("products", "Products", "number"), col("stock_value", "Stock value", "money"),
             col("sales", "Shop sales", "money"), col("online", "Online orders", "money")],
            data, [{"label": "Branches", "value": len(data)},
                   {"label": "Total sales", "value": sum((Decimal(r["sales"]) + Decimal(r["online"]) for r in data), Decimal(0)),
                    "type": "money"}])


def customers_report(branch, since):
    qs = Customer.objects.select_related("user").prefetch_related("addresses", "orders")
    if branch is not None:
        qs = qs.filter(orders__branch_id=branch).distinct()
    data = []
    for c in qs:
        orders = [o for o in c.orders.all() if o.status != Order.CANCELLED and (branch is None or o.branch_id == branch)]
        city = next((a.city for a in c.addresses.all() if a.is_default), "")
        data.append({"username": c.user.username, "name": f"{c.user.first_name} {c.user.last_name}".strip(),
                     "city": city, "registered": c.created_at, "orders": len(orders),
                     "spent": sum((o.total for o in orders), Decimal(0)),
                     "status": "Active" if c.user.is_active else "Blocked"})
    data.sort(key=lambda r: -r["spent"])
    return ([col("username", "Username"), col("name", "Name"), col("city", "City"), col("registered", "Registered", "date"),
             col("orders", "Orders", "number"), col("spent", "Spent", "money"), col("status", "Status")],
            data, [{"label": "Customers", "value": len(data)},
                   {"label": "Total spent", "value": sum((r["spent"] for r in data), Decimal(0)), "type": "money"}])


def users_report(branch, since):
    qs = mine(User.objects.select_related("profile__branch").filter(profile__isnull=False)
              .exclude(profile__role=Profile.CUSTOMER), branch, "profile__branch_id").order_by("username")
    data = [{"username": u.username, "name": f"{u.first_name} {u.last_name}".strip(), "role": u.profile.get_role_display(),
             "branch": u.profile.branch.name if u.profile.branch else "All branches",
             "status": "Active" if u.is_active else "Deactivated", "last_login": u.last_login,
             "logins": AuditLog.objects.filter(user=u, action="LOGIN_SUCCESS", timestamp__gte=since).count()} for u in qs]
    return ([col("username", "Username"), col("name", "Name"), col("role", "Role"), col("branch", "Branch"),
             col("status", "Status"), col("last_login", "Last login", "date"), col("logins", "Logins in period", "number")],
            data, [{"label": "Users", "value": len(data)}, {"label": "Active", "value": sum(r["status"] == "Active" for r in data)}])


def logs_report(branch, since):
    qs = AuditLog.objects.select_related("branch").filter(timestamp__gte=since)[:3000]
    data = [{"date": l.timestamp, "user": l.username, "branch": l.branch.name if l.branch else "", "action": l.action,
             "details": l.details, "ip": l.ip_address} for l in qs]
    return ([col("date", "Date", "date"), col("user", "User"), col("branch", "Branch"), col("action", "Action"),
             col("details", "Details"), col("ip", "IP address")],
            data, [{"label": "Log rows", "value": len(data)},
                   {"label": "Failed logins", "value": sum(r["action"] == "LOGIN_FAILED" for r in data)},
                   {"label": "Denied actions", "value": sum(r["action"].endswith("DENIED") for r in data)}])


def backups_report(branch, since):
    files = list_backups()
    done = AuditLog.objects.filter(timestamp__gte=since, action__in=[
        "BACKUP_CREATE", "BACKUP_AUTO", "BACKUP_FAILED", "BACKUP_VERIFY", "RESTORE_COMPLETED", "RESTORE_FAILED"])
    data = [{"date": l.timestamp, "action": l.action, "user": l.username, "details": l.details, "ip": l.ip_address}
            for l in done]
    return ([col("date", "Date", "date"), col("action", "Action"), col("user", "By"), col("details", "Details"),
             col("ip", "IP address")],
            data, [{"label": "Backup files", "value": len(files)},
                   {"label": "Verified files", "value": sum(f["verified"] for f in files)},
                   {"label": "Restores", "value": sum(r["action"] == "RESTORE_COMPLETED" for r in data)},
                   {"label": "Failures", "value": sum(r["action"].endswith("FAILED") for r in data)}])


BUILDERS = {"sales": sales_report, "products": products_report, "inventory": inventory_report, "orders": orders_report,
            "payments": payments_report, "transfers": transfers_report, "branches": branches_report,
            "customers": customers_report, "users": users_report, "logs": logs_report, "backups": backups_report}
