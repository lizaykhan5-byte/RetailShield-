import sqlite3

from django.apps import AppConfig
from django.db.backends.signals import connection_created

LOCK_AUDIT_LOG = [
    """CREATE TRIGGER IF NOT EXISTS auditlog_no_update BEFORE UPDATE ON inventory_auditlog
       BEGIN SELECT RAISE(ABORT, 'Audit logs are read-only'); END;""",
    """CREATE TRIGGER IF NOT EXISTS auditlog_no_delete BEFORE DELETE ON inventory_auditlog
       BEGIN SELECT RAISE(ABORT, 'Audit logs cannot be deleted'); END;""",
]


def lock_audit_log(sender, connection, **kwargs):
    if connection.vendor != "sqlite":
        return
    for sql in LOCK_AUDIT_LOG:
        try:
            connection.connection.execute(sql)
        except sqlite3.OperationalError:
            pass


class InventoryConfig(AppConfig):
    name = "inventory"

    def ready(self):
        connection_created.connect(lock_audit_log)
