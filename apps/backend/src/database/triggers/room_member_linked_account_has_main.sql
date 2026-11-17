-- Safeguarding: a linked account is never in a room without its main account. The reconcile keeps this true, and
-- this trigger refuses any commit where it is not. It runs at the end of the transaction, since the reconcile writes
-- both rows in one transaction in either order.
CREATE OR REPLACE FUNCTION app.check_room_member_linked_account_has_main() RETURNS trigger AS $$
DECLARE
  main_user_id uuid;
BEGIN
  IF NEW.left_at IS NULL THEN
    SELECT linked_to_user_id INTO main_user_id
    FROM sync.workspace_member
    WHERE workspace_id = NEW.workspace_id AND user_id = NEW.user_id;

    IF main_user_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM sync.room_member
      WHERE room_id = NEW.room_id AND user_id = main_user_id AND left_at IS NULL
    ) THEN
      RAISE EXCEPTION 'linked account % is in room % without its main account', NEW.user_id, NEW.room_id;
    END IF;
  ELSIF EXISTS (
    SELECT 1
    FROM sync.workspace_member linked
    JOIN sync.room_member linked_member
      ON linked_member.user_id = linked.user_id AND linked_member.room_id = NEW.room_id
    WHERE linked.workspace_id = NEW.workspace_id
      AND linked.linked_to_user_id = NEW.user_id
      AND linked_member.left_at IS NULL
  ) THEN
    RAISE EXCEPTION 'main account % left room % while a linked account is in it', NEW.user_id, NEW.room_id;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER room_member_linked_account_has_main
  AFTER INSERT OR UPDATE ON sync.room_member
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION app.check_room_member_linked_account_has_main();
