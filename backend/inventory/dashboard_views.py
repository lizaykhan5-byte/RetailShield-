from datetime import timedelta

from django.conf import settings
from django.contrib.auth.models import User
from django.db.models import Count, DecimalField, ExpressionWrapper, F, Q, Sum
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import AuditLog, Product, Profile, PurchaseOrder, Sale, StockTransfer
from .permissions import get_profile

LOW_STOCK_LEVEL = 10


@api_view(["GET"])
def dashboard(request):
    profile = get_profile(request.user)
    is_super = profile.role == Profile.SUPER_ADMIN
    is_admin = profile.role in (Profile.SUPER_ADMIN, Profile.BRANCH_ADMIN)

    products = Product.objects.select_related("branch")
    orders = PurchaseOrder.objects.all()
    transfers = StockTransfer.objects.all()
    users = User.objects.filter(profile__isnull=False, is_active=True).exclude(profile__role=Profile.CUSTOMER)
    logs = AuditLog.objects.all()
    sales = Sale.objects.all()
    if not is_super:
        b = profile.branch_id
        products = products.filter(branch_id=b)
        orders = orders.filter(branch_id=b)
        transfers = transfers.filter(Q(from_branch_id=b) | Q(to_branch_id=b))
        users = users.filter(profile__branch_id=b)
        logs = logs.filter(branch_id=b)
        sales = sales.filter(branch_id=b)

    value = ExpressionWrapper(F("stock") * F("price"), output_field=DecimalField(max_digits=14, decimal_places=2))
    by_branch = (products.values("branch__name")
                 .annotate(units=Sum("stock"), value=Sum(value), items=Count("id"))
                 .order_by("branch__name"))
    totals = products.aggregate(units=Sum("stock"), value=Sum(value))

    data = {
        "low_stock_level": LOW_STOCK_LEVEL,
        "cards": {
            "products": products.count(),
            "stock_units": totals["units"] or 0,
            "stock_value": float(totals["value"] or 0),
            "low_stock": products.filter(stock__lt=LOW_STOCK_LEVEL).count(),
            "pending_transfers": transfers.filter(status=StockTransfer.PENDING).count(),
            "open_orders": orders.filter(status__in=[PurchaseOrder.DRAFT, PurchaseOrder.APPROVED]).count(),
            "active_users": users.count(),
        },
        "stock_by_branch": [
            {"branch": r["branch__name"], "units": r["units"] or 0, "value": float(r["value"] or 0), "items": r["items"]}
            for r in by_branch
        ],
        "low_stock_items": [
            {"id": p.id, "name": p.name, "sku": p.sku, "stock": p.stock, "branch": p.branch.name}
            for p in products.filter(stock__lt=LOW_STOCK_LEVEL).order_by("stock")[:8]
        ],
        "orders_by_status": dict(orders.values_list("status").annotate(n=Count("id")).order_by()),
    }

    data["sales"] = sales_summary(sales)

    from .models import Branch, Customer, Order
    online = Order.objects.all() if is_super else Order.objects.filter(branch_id=profile.branch_id)
    month = online.filter(created_at__gte=timezone.now() - timedelta(days=30)).exclude(status=Order.CANCELLED)
    data["online"] = {
        "pending": online.filter(status=Order.PENDING).count(),
        "to_send": online.filter(status__in=[Order.CONFIRMED, Order.PACKED]).count(),
        "shipped": online.filter(status=Order.SHIPPED).count(),
        "orders_30d": month.count(),
        "revenue_30d": float(month.aggregate(v=Sum("total"))["v"] or 0),
    }
    if is_super:
        data["overview"] = {
            "branches": Branch.objects.count(),
            "open_branches": Branch.objects.filter(is_active=True).count(),
            "staff_users": User.objects.filter(is_active=True, profile__isnull=False)
            .exclude(profile__role=Profile.CUSTOMER).count(),
            "customers": Customer.objects.filter(user__is_active=True).count(),
            "orders": Order.objects.count(),
        }

    if is_super or (is_admin and settings.BRANCH_ADMIN_CAN_VIEW_LOGS):
        today = timezone.localdate()
        days = [today - timedelta(days=i) for i in range(6, -1, -1)]
        week = logs.filter(timestamp__date__gte=days[0])
        rows = (week.filter(action__in=["LOGIN_SUCCESS", "LOGIN_FAILED"])
                .values("timestamp__date", "action").annotate(n=Count("id")).order_by())
        counts = {(r["timestamp__date"], r["action"]): r["n"] for r in rows}
        day_ago = timezone.now() - timedelta(hours=24)
        data["security"] = {
            "failed_logins_24h": logs.filter(action="LOGIN_FAILED", timestamp__gte=day_ago).count(),
            "blocked_24h": logs.filter(action__in=["LOGIN_BLOCKED", "LOGIN_RATE_LIMITED", "IP_BLOCKED", "LOGIN_IP_BLOCKED"], timestamp__gte=day_ago).count(),
            "denied_24h": logs.filter(action__endswith="DENIED", timestamp__gte=day_ago).count(),
            "logins_7d": [
                {"day": d.strftime("%a"), "ok": counts.get((d, "LOGIN_SUCCESS"), 0),
                 "failed": counts.get((d, "LOGIN_FAILED"), 0)}
                for d in days
            ],
        }
        data["recent_activity"] = [
            {"id": l.id, "timestamp": l.timestamp, "username": l.username, "action": l.action, "details": l.details}
            for l in logs.order_by("-timestamp")[:7]
        ]
    return Response(data)


def sales_summary(sales):
    revenue = ExpressionWrapper(F("quantity") * F("unit_price"), output_field=DecimalField(max_digits=14, decimal_places=2))
    profit = ExpressionWrapper(F("quantity") * (F("unit_price") - F("unit_cost")),
                               output_field=DecimalField(max_digits=14, decimal_places=2))
    today = timezone.localdate()
    month = sales.filter(created_at__date__gte=today - timedelta(days=29))

    def totals(qs):
        t = qs.aggregate(revenue=Sum(revenue), profit=Sum(profit), units=Sum("quantity"), count=Count("id"))
        return {k: float(v or 0) for k, v in t.items()}

    days = [today - timedelta(days=i) for i in range(13, -1, -1)]
    per_day = {r["created_at__date"]: r for r in
               sales.filter(created_at__date__gte=days[0]).values("created_at__date")
               .annotate(revenue=Sum(revenue), profit=Sum(profit)).order_by()}
    top = (month.values("product__name").annotate(revenue=Sum(revenue), units=Sum("quantity"))
           .order_by("-revenue")[:6])
    by_branch = month.values("branch__name").annotate(revenue=Sum(revenue), profit=Sum(profit)).order_by("-revenue")
    return {
        "today": totals(sales.filter(created_at__date=today)),
        "last_30_days": totals(month),
        "per_day": [{"day": d.strftime("%d %b"),
                     "revenue": float((per_day.get(d) or {}).get("revenue") or 0),
                     "profit": float((per_day.get(d) or {}).get("profit") or 0)} for d in days],
        "top_products": [{"name": r["product__name"], "revenue": float(r["revenue"] or 0), "units": r["units"]} for r in top],
        "by_branch": [{"branch": r["branch__name"], "revenue": float(r["revenue"] or 0), "profit": float(r["profit"] or 0)}
                      for r in by_branch],
    }
