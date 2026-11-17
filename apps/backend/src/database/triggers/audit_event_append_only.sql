-- The audit log only grows. Any update or delete is refused.
CREATE OR REPLACE FUNCTION app.refuse_audit_event_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'app.audit_event is append-only';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_event_append_only
  BEFORE UPDATE OR DELETE ON app.audit_event
  FOR EACH ROW EXECUTE FUNCTION app.refuse_audit_event_change();
