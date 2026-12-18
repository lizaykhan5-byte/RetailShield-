import os
from datetime import timedelta

from django.contrib.auth.models import User
from django.utils import timezone

from .audit import log_action
from .models import AuditLog, Incident, Notification
from .notify import notify, super_admins

MAX_FAILED_ATTEMPTS = 5
LOCKOUT_MINUTES = int(os.environ.get("LOGIN_LOCK_MINUTES", "15"))
SECOND_CHANCE_ATTEMPTS = 2
LONG_LOCK_HOURS = 24
IP_BLOCK_HOURS = 24
MEMORY_HOURS = 24

RESET_ACTIONS = ["LOGIN_SUCCESS", "ACCOUNT_UNLOCKED"]


def last_reset(username):
    return (AuditLog.objects.filter(username=username, action__in=RESET_ACTIONS)
            .order_by("-timestamp").values_list("timestamp", flat=True).first())


def last_unblock(ip):
    return (AuditLog.objects.filter(action="IP_UNBLOCKED", details__startswith=f"{ip} ")
            .order_by("-timestamp").values_list("timestamp", flat=True).first())


def ip_block(ip):
    if not ip:
        return None
    since = timezone.now() - timedelta(hours=IP_BLOCK_HOURS)
    rows = AuditLog.objects.filter(action="IP_BLOCKED", ip_address=ip, timestamp__gte=since)
    unblocked = last_unblock(ip)
    if unblocked:
        rows = rows.filter(timestamp__gt=unblocked)
    return rows.order_by("-timestamp").first()


def blocked_ips():
    since = timezone.now() - timedelta(hours=IP_BLOCK_HOURS)
    ips = (AuditLog.objects.filter(action="IP_BLOCKED", timestamp__gte=since)
           .order_by().values_list("ip_address", flat=True).distinct())
    rows = []
    for ip in ips:
        row = ip_block(ip)
        if row:
            rows.append({"ip": ip, "blocked_at": row.timestamp, "until": row.timestamp + timedelta(hours=IP_BLOCK_HOURS),
                         "username": row.username, "details": row.details})
    return sorted(rows, key=lambda r: r["blocked_at"], reverse=True)


def account_locks(username):
    since = timezone.now() - timedelta(hours=MEMORY_HOURS)
    reset = last_reset(username)
    if reset and reset > since:
        since = reset
    return AuditLog.objects.filter(username=username, timestamp__gt=since,
                                   action__in=["ACCOUNT_LOCKED", "ACCOUNT_LOCKED_LONG"]).order_by("-timestamp")


def account_state(username):
    now = timezone.now()
    locks = account_locks(username)
    long_lock = locks.filter(action="ACCOUNT_LOCKED_LONG").first()
    if long_lock and now < long_lock.timestamp + timedelta(hours=LONG_LOCK_HOURS):
        return "long", long_lock.timestamp + timedelta(hours=LONG_LOCK_HOURS), None
    lock = locks.filter(action="ACCOUNT_LOCKED").first()
    if lock:
        until = lock.timestamp + timedelta(minutes=LOCKOUT_MINUTES)
        if now < until:
            return "locked", until, lock
        return "after_lock", until, lock
    return "ok", None, None


def locked_accounts():
    since = timezone.now() - timedelta(hours=MEMORY_HOURS)
    names = (AuditLog.objects.filter(action__in=["ACCOUNT_LOCKED", "ACCOUNT_LOCKED_LONG"], timestamp__gte=since)
             .order_by().values_list("username", flat=True).distinct())
    rows = []
    for name in names:
        state, until, _ = account_state(name)
        if state in ("locked", "long"):
            rows.append({"username": name, "until": until, "long": state == "long"})
    return sorted(rows, key=lambda r: r["until"], reverse=True)


def failures_since(when, username=None, ip=None):
    rows = AuditLog.objects.filter(action="LOGIN_FAILED", timestamp__gt=when)
    if username is not None:
        rows = rows.filter(username=username)
    if ip is not None:
        rows = rows.filter(ip_address=ip)
    return rows.count()


def first_window_failures(username):
    since = timezone.now() - timedelta(minutes=LOCKOUT_MINUTES)
    reset = last_reset(username)
    if reset and reset > since:
        since = reset
    locks = account_locks(username)
    if locks.exists():
        lock_end = locks.first().timestamp + timedelta(minutes=LOCKOUT_MINUTES)
        if lock_end > since:
            since = lock_end
    return AuditLog.objects.filter(username=username, action="LOGIN_FAILED", timestamp__gte=since).count()


def ip_repeat_lock(ip):
    if not ip:
        return None
    now = timezone.now()
    since = now - timedelta(hours=MEMORY_HOURS)
    unblocked = last_unblock(ip)
    if unblocked and unblocked > since:
        since = unblocked
    for lock in AuditLog.objects.filter(action="ACCOUNT_LOCKED", ip_address=ip, timestamp__gt=since).order_by("-timestamp"):
        reset = last_reset(lock.username)
        if reset and reset > lock.timestamp:
            continue
        lock_end = lock.timestamp + timedelta(minutes=LOCKOUT_MINUTES)
        if now < lock_end:
            continue
        if failures_since(lock_end, ip=ip) >= SECOND_CHANCE_ATTEMPTS:
            return lock
        return None
    return None


def block_ip(request, ip, username, locked_name, known_user, reason):
    log_action(request, "ACCOUNT_LOCKED_LONG",
               f"Locked for {LONG_LOCK_HOURS} hours (or until Super Admin unlocks it): {reason}",
               user=User.objects.filter(username=locked_name).first(), username=locked_name)
    log_action(request, "IP_BLOCKED", f"{ip} blocked for {IP_BLOCK_HOURS} hours: {reason}",
               user=known_user, username=username)
    branch = getattr(getattr(known_user, "profile", None), "branch", None)
    Incident.objects.create(
        title=f"Repeated login attack from {ip}"[:150], severity=Incident.HIGH, branch=branch,
        description=(f"Account '{locked_name}' was locked after {MAX_FAILED_ATTEMPTS} wrong passwords. "
                     f"When the {LOCKOUT_MINUTES} minute lock ended, {SECOND_CHANCE_ATTEMPTS} more wrong passwords "
                     f"came again (last try on '{username}' from {ip}). {reason}."),
        action_taken=(f"System blocked IP {ip} for {IP_BLOCK_HOURS} hours and locked '{locked_name}' for "
                      f"{LONG_LOCK_HOURS} hours. Super Admin can unblock the IP in Security Center and unlock "
                      f"the account on the Audit Logs page."))
    notify(super_admins(), Notification.SECURITY, f"IP blocked: {ip}",
           f"Repeated wrong passwords on '{locked_name}' after its lock ended. IP {ip} is blocked and an incident was created.",
           "/security")


def blocked_response_text():
    return "Access from your network is blocked because of repeated failed logins. Please contact the Super Admin."
