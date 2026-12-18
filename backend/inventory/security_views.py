import uuid
from datetime import datetime, timedelta

from django.conf import settings
from django.contrib.auth.hashers import check_password, identify_hasher
from django.contrib.auth.models import User
from django.db import DatabaseError, connection, transaction
from django.db.models import Count, Q
from django.utils import timezone
from rest_framework import serializers, viewsets
from rest_framework.decorators import api_view
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.test import APIClient

from . import lockout
from .audit import SELF_CHECK, log_action
from .backup import CLOUD_MESSAGE, is_sqlite, list_backups
from .models import AuditLog, Incident, Profile, SecurityTest
from .permissions import is_super_admin
from .validators import no_html

DEMO_PASSWORD = "Demo@Shield2026"


def only_super_admin(request):
    if not is_super_admin(request.user):
        log_action(request, "SECURITY_DENIED", "Tried to open the Security Center")
        raise PermissionDenied("Only Super Admin can open the Security Center.")


@api_view(["GET"])
def security_overview(request):
    only_super_admin(request)
    day_ago = timezone.now() - timedelta(hours=24)
    logs = AuditLog.objects.filter(timestamp__gte=day_ago)
    failed = logs.filter(action="LOGIN_FAILED")
    ips = (failed.values("ip_address").annotate(n=Count("id"), users=Count("username", distinct=True))
           .filter(n__gte=5).order_by("-n")[:10])
    suspicious = []
    for row in ips:
        names = list(failed.filter(ip_address=row["ip_address"]).order_by().values_list("username", flat=True).distinct()[:5])
        suspicious.append({"ip": row["ip_address"], "failed": row["n"], "accounts": row["users"], "usernames": names})
    locked = sorted(set(logs.filter(action__in=["LOGIN_BLOCKED", "ACCOUNT_LOCKED"]).values_list("username", flat=True)))
    blocked = lockout.blocked_ips()
    backups = list_backups()
    last_backup = backups[0] if backups else None
    last_run = SecurityTest.objects.order_by("-created_at").values_list("run_id", flat=True).first()
    run = SecurityTest.objects.filter(run_id=last_run) if last_run else SecurityTest.objects.none()
    return Response({
        "cards": {
            "failed_logins_24h": failed.count(),
            "locked_accounts_24h": len(locked),
            "denied_24h": logs.filter(action__endswith="DENIED").count(),
            "open_incidents": Incident.objects.exclude(status=Incident.RESOLVED).count(),
            "blocked_ips": len(blocked),
        },
        "locked_accounts": locked,
        "locked_now": lockout.locked_accounts(),
        "blocked_ips": blocked,
        "rules": {"attempts": lockout.MAX_FAILED_ATTEMPTS, "lock_minutes": lockout.LOCKOUT_MINUTES,
                  "second_chance": lockout.SECOND_CHANCE_ATTEMPTS, "ip_block_hours": lockout.IP_BLOCK_HOURS},
        "suspicious_ips": suspicious,
        "recent_alerts": [
            {"id": l.id, "timestamp": l.timestamp, "username": l.username, "action": l.action,
             "details": l.details, "ip": l.ip_address, "branch": l.branch.name if l.branch else ""}
            for l in AuditLog.objects.select_related("branch").filter(
                Q(action__in=["LOGIN_FAILED", "LOGIN_BLOCKED", "LOGIN_RATE_LIMITED", "PASSWORD_RESET_FAILED",
                              "ACCOUNT_LOCKED", "ACCOUNT_LOCKED_LONG", "IP_BLOCKED", "IP_UNBLOCKED", "LOGIN_IP_BLOCKED",
                              "RESTORE_COMPLETED", "RESTORE_FAILED", "BACKUP_FAILED"]) | Q(action__endswith="DENIED")
            ).order_by("-timestamp")[:15]
        ],
        "last_backup": last_backup,
        "last_test": {"run_id": last_run, "total": run.count(),
                      "passed": run.filter(result=SecurityTest.PASSED).count(),
                      "failed": run.filter(result=SecurityTest.FAILED).count(),
                      "warning": run.filter(result=SecurityTest.WARNING).count(),
                      "at": run.first().created_at if last_run else None},
    })


@api_view(["POST"])
def unblock_ip(request):
    only_super_admin(request)
    ip = (request.data.get("ip") or "").strip()
    if not ip:
        return Response({"detail": "IP address is required."}, status=400)
    if not lockout.ip_block(ip):
        return Response({"detail": f"{ip} is not blocked."}, status=400)
    log_action(request, "IP_UNBLOCKED", f"{ip} unblocked by {request.user.username}")
    return Response({"detail": f"{ip} is unblocked."})


class Check:
    def __init__(self, request):
        self.request, self.rows = request, []
        self.run_id = "RUN-" + timezone.localtime().strftime("%m%d-%H%M%S")

    def add(self, category, name, ok, evidence, warn=False):
        result = SecurityTest.PASSED if ok else (SecurityTest.WARNING if warn else SecurityTest.FAILED)
        self.rows.append(SecurityTest(run_id=self.run_id, category=category, name=name, result=result,
                                      evidence=evidence, source="self-check", tested_by=self.request.user))


def live_client(user=None):
    client = APIClient(HTTP_HOST="127.0.0.1")
    if user is not None:
        client.force_authenticate(user)
    return client


@api_view(["POST"])
def security_self_check(request):
    only_super_admin(request)
    c = Check(request)

    c.add("config", "Debug mode is off", not settings.DEBUG, f"DEBUG = {settings.DEBUG}. "
          "True is fine on your laptop for the demo; set it to False on a real server.", warn=True)
    c.add("config", "Secret key is not the default one", not settings.SECRET_KEY.startswith("django-insecure"),
          "Key starts with 'django-insecure'. Put a new random key in an environment variable on a real server."
          if settings.SECRET_KEY.startswith("django-insecure") else "Custom secret key in use.", warn=True)
    c.add("config", "Clickjacking protection (X-Frame-Options)", settings.X_FRAME_OPTIONS == "DENY",
          f"X_FRAME_OPTIONS = {settings.X_FRAME_OPTIONS}")
    c.add("config", "Content-Security-Policy header", bool(getattr(settings, "SECURE_CSP", None)),
          f"script-src = {getattr(settings, 'SECURE_CSP', {}).get('script-src')}")
    c.add("config", "No MIME sniffing", settings.SECURE_CONTENT_TYPE_NOSNIFF, "SECURE_CONTENT_TYPE_NOSNIFF = True")
    rates = settings.REST_FRAMEWORK.get("DEFAULT_THROTTLE_RATES", {})
    c.add("auth", "Rate limits on login, sign-up and password reset", {"anon", "register", "password_reset"} <= set(rates),
          f"Rates: {rates}")
    c.add("auth", "Account lockout and IP block", lockout.MAX_FAILED_ATTEMPTS <= 5 and lockout.SECOND_CHANCE_ATTEMPTS <= 3,
          f"{lockout.MAX_FAILED_ATTEMPTS} wrong passwords -> account locked {lockout.LOCKOUT_MINUTES} min; "
          f"{lockout.SECOND_CHANCE_ATTEMPTS} more after the lock -> IP blocked {lockout.IP_BLOCK_HOURS} h, incident + alert")
    c.add("auth", "Strong password rules", len(settings.AUTH_PASSWORD_VALIDATORS) >= 4,
          f"{len(settings.AUTH_PASSWORD_VALIDATORS)} password validators (length, common, numeric, similarity)")

    plain, algos = [], set()
    for username, pw in User.objects.values_list("username", "password"):
        try:
            algos.add(identify_hasher(pw).algorithm)
        except ValueError:
            if pw and not pw.startswith("!"):
                plain.append(username)
    c.add("auth", "All passwords are hashed", not plain,
          f"Hash types: {', '.join(sorted(algos))}" + (f". NOT hashed: {', '.join(plain)}" if plain else ""))
    weak = [u.username for u in User.objects.filter(profile__role=Profile.SUPER_ADMIN, is_active=True)
            if check_password(DEMO_PASSWORD, u.password)]
    c.add("auth", "Super Admin does not use the demo password", not weak,
          f"Using the demo password: {', '.join(weak)}" if weak else "No Super Admin uses the shared demo password.")

    flag = SELF_CHECK.set(True)
    try:
        r = live_client().get("/api/products/")
        c.add("access", "No token: product list is refused", r.status_code == 401, f"GET /api/products/ without login -> HTTP {r.status_code}")
        customer = User.objects.filter(is_active=True, profile__role=Profile.CUSTOMER).first()
        if customer:
            r = live_client(customer).get("/api/users/")
            c.add("access", "Customer can't open staff APIs", r.status_code == 403,
                  f"GET /api/users/ as customer {customer.username} -> HTTP {r.status_code}")
        staff = User.objects.filter(is_active=True, profile__role=Profile.STAFF).select_related("profile").first()
        if staff:
            r = live_client(staff).get("/api/backups/")
            c.add("access", "Staff can't open backups", r.status_code == 403, f"GET /api/backups/ as {staff.username} -> HTTP {r.status_code}")
            from .models import Product
            other = Product.objects.exclude(branch_id=staff.profile.branch_id).first()
            if other:
                r = live_client(staff).get(f"/api/products/{other.id}/")
                c.add("access", "Branch isolation: other branch's product is hidden", r.status_code == 404,
                      f"GET /api/products/{other.id}/ ({other.branch.name}) as {staff.username} -> HTTP {r.status_code}")
            r = live_client(staff).get("/api/products/", {"search": "' OR '1'='1"})
            rows = r.json() if r.status_code == 200 else []
            rows = rows.get("results", rows) if isinstance(rows, dict) else rows
            c.add("injection", "SQL injection in product search", r.status_code == 200 and len(rows) == 0,
                  f"search=' OR '1'='1 -> HTTP {r.status_code}, {len(rows)} rows (0 means the text was treated as text)")
    finally:
        SELF_CHECK.reset(flag)
    from .serializers import ProductSerializer
    s = ProductSerializer(data={"name": "<script>alert(1)</script>", "sku": "XSS-TEST", "price": "1", "stock": 1})
    c.add("xss", "XSS: HTML in a product name is refused", not s.is_valid() and "name" in s.errors,
          f"Server answer: {s.errors.get('name', ['accepted!'])[0]}")

    with connection.cursor() as cur:
        if connection.vendor == "postgresql":
            cur.execute("SELECT tgname FROM pg_trigger WHERE tgrelid = 'inventory_auditlog'::regclass AND NOT tgisinternal")
        else:
            cur.execute("SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='inventory_auditlog'")
        triggers = [t[0] for t in cur.fetchall()]
    blocked = False
    try:
        with transaction.atomic():
            with connection.cursor() as cur:
                cur.execute("UPDATE inventory_auditlog SET details = details WHERE id = (SELECT MAX(id) FROM inventory_auditlog)")
    except DatabaseError:
        blocked = True
    c.add("data", "Audit logs can't be edited", blocked and len(triggers) >= 2,
          f"Triggers: {', '.join(triggers) or 'none'}; test UPDATE was {'blocked' if blocked else 'ALLOWED'}")
    backups = list_backups()
    if not is_sqlite():
        c.add("data", "Database backups (cloud)", True, CLOUD_MESSAGE)
    elif backups:
        newest = backups[0]
        age = datetime.now() - datetime.strptime(newest["created_at"], "%Y-%m-%d %H:%M:%S")
        c.add("data", "A backup was made in the last 24 hours", age < timedelta(hours=24),
              f"Newest: {newest['filename']} ({age.days} days {age.seconds // 3600} h old)", warn=True)
        c.add("data", "Newest backup is unchanged (SHA-256)", newest["verified"], f"{newest['filename']}: verified = {newest['verified']}")
    else:
        c.add("data", "A backup exists", False, "No backups yet. Click Backup Now.")

    SecurityTest.objects.bulk_create(c.rows)
    passed = sum(r.result == SecurityTest.PASSED for r in c.rows)
    log_action(request, "SECURITY_SELF_CHECK", f"{c.run_id}: {passed}/{len(c.rows)} passed")
    return Response({"run_id": c.run_id, "results": [test_row(t) for t in c.rows]})


def test_row(t):
    return {"id": t.id, "run_id": t.run_id, "target": t.target, "category": t.category,
            "category_label": t.get_category_display(), "name": t.name, "result": t.result, "evidence": t.evidence,
            "source": t.source, "tested_by": t.tested_by.username if t.tested_by else "", "created_at": t.created_at}


class SecurityTestSerializer(serializers.ModelSerializer):
    class Meta:
        model = SecurityTest
        fields = ["id", "run_id", "target", "category", "name", "result", "evidence", "source", "created_at"]
        read_only_fields = ["id", "run_id", "source", "created_at"]

    def validate(self, data):
        for field in ("target", "name", "evidence"):
            no_html(data.get(field, ""))
        return data


class SecurityTestViewSet(viewsets.ModelViewSet):
    serializer_class = SecurityTestSerializer
    http_method_names = ["get", "post"]

    def get_queryset(self):
        only_super_admin(self.request)
        return SecurityTest.objects.select_related("tested_by")[:1000]

    def list(self, request, *args, **kwargs):
        return Response([test_row(t) for t in self.get_queryset()])

    def perform_create(self, serializer):
        only_super_admin(self.request)
        test = serializer.save(run_id="MANUAL-" + uuid.uuid4().hex[:6].upper(), source="manual", tested_by=self.request.user)
        log_action(self.request, "SECURITY_TEST_RECORDED", f"{test.name}: {test.result}")


class IncidentSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source="branch.name", read_only=True, default="")
    reported_by_name = serializers.CharField(source="reported_by.username", read_only=True, default="")

    class Meta:
        model = Incident
        fields = ["id", "title", "severity", "status", "branch", "branch_name", "description", "action_taken",
                  "reported_by_name", "created_at", "resolved_at"]
        read_only_fields = ["id", "created_at", "resolved_at"]

    def validate(self, data):
        for field in ("title", "description", "action_taken"):
            no_html(data.get(field, ""))
        return data


class IncidentViewSet(viewsets.ModelViewSet):
    serializer_class = IncidentSerializer
    http_method_names = ["get", "post", "patch"]

    def get_queryset(self):
        only_super_admin(self.request)
        return Incident.objects.select_related("branch", "reported_by")

    def perform_create(self, serializer):
        incident = serializer.save(reported_by=self.request.user)
        log_action(self.request, "INCIDENT_CREATE", f"#{incident.id} [{incident.severity}] {incident.title}",
                   branch=incident.branch)

    def perform_update(self, serializer):
        incident = serializer.instance
        resolved_at = incident.resolved_at
        status = serializer.validated_data.get("status", incident.status)
        if status == Incident.RESOLVED and not resolved_at:
            resolved_at = timezone.now()
        elif status != Incident.RESOLVED:
            resolved_at = None
        incident = serializer.save(resolved_at=resolved_at)
        log_action(self.request, "INCIDENT_UPDATE", f"#{incident.id} {incident.status}: {incident.title}",
                   branch=incident.branch)
