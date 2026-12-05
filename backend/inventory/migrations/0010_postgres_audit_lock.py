from django.db import migrations

LOCK = """
CREATE OR REPLACE FUNCTION auditlog_read_only() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'Audit logs are read-only';
END;
$$ LANGUAGE plpgsql;
DROP TRIGGER IF EXISTS auditlog_no_update ON inventory_auditlog;
CREATE TRIGGER auditlog_no_update BEFORE UPDATE ON inventory_auditlog
    FOR EACH ROW EXECUTE FUNCTION auditlog_read_only();
DROP TRIGGER IF EXISTS auditlog_no_delete ON inventory_auditlog;
CREATE TRIGGER auditlog_no_delete BEFORE DELETE ON inventory_auditlog
    FOR EACH ROW EXECUTE FUNCTION auditlog_read_only();
"""


def lock(apps, schema_editor):
    if schema_editor.connection.vendor == "postgresql":
        schema_editor.execute(LOCK)


class Migration(migrations.Migration):
    dependencies = [("inventory", "0009_notifications_security")]
    operations = [migrations.RunPython(lock, migrations.RunPython.noop)]
