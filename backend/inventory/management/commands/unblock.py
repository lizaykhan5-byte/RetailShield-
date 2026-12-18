import ipaddress

from django.core.management.base import BaseCommand, CommandError

from inventory import lockout
from inventory.models import AuditLog


class Command(BaseCommand):
    help = "Unblock an IP address or unlock an account. Example: python manage.py unblock 127.0.0.1"

    def add_arguments(self, parser):
        parser.add_argument("targets", nargs="*", help="IP addresses or usernames")
        parser.add_argument("--all", action="store_true", help="unblock every blocked IP and unlock every locked account")
        parser.add_argument("--list", action="store_true", help="only show what is blocked")

    def handle(self, *args, **options):
        ips = lockout.blocked_ips()
        accounts = lockout.locked_accounts()
        if options["list"] or (not options["targets"] and not options["all"]):
            self.stdout.write("Blocked IPs: " + (", ".join(r["ip"] for r in ips) or "none"))
            self.stdout.write("Locked accounts: " + (", ".join(r["username"] for r in accounts) or "none"))
            if not options["list"]:
                self.stdout.write("Use: python manage.py unblock 127.0.0.1   or   python manage.py unblock --all")
            return
        targets = list(options["targets"])
        if options["all"]:
            targets += [r["ip"] for r in ips] + [r["username"] for r in accounts]
        if not targets:
            self.stdout.write("Nothing is blocked.")
            return
        for target in dict.fromkeys(targets):
            try:
                ipaddress.ip_address(target)
                is_ip = True
            except ValueError:
                is_ip = False
            if is_ip:
                if not lockout.ip_block(target):
                    self.stdout.write(f"{target} is not blocked.")
                    continue
                AuditLog.objects.create(username="system", action="IP_UNBLOCKED", ip_address="127.0.0.1",
                                        details=f"{target} unblocked from the command line")
                self.stdout.write(self.style.SUCCESS(f"IP {target} unblocked."))
            else:
                if not target.strip():
                    raise CommandError("Empty username.")
                AuditLog.objects.create(username=target, action="ACCOUNT_UNLOCKED", ip_address="127.0.0.1",
                                        details=f"Unlocked {target} from the command line")
                self.stdout.write(self.style.SUCCESS(f"Account {target} unlocked."))
