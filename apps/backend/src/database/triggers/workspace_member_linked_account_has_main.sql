-- Safeguarding: linking an account must leave its main account in every room the linked account is in. Checked at
-- the end of the transaction, after the reconcile has added the main account.
CREATE OR REPLACE FUNCTION app.check_workspace_member_linked_account_has_main() RETURNS trigger AS $$
BEGIN
  IF NEW.linked_to_user_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM sync.room_member linked_member
    WHERE linked_member.user_id = NEW.user_id
      AND linked_member.workspace_id = NEW.workspace_id
      AND linked_member.left_at IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM sync.room_member main_member
        WHERE main_member.room_id = linked_member.room_id
          AND main_member.user_id = NEW.linked_to_user_id
          AND main_member.left_at IS NULL
      )
  ) THEN
    RAISE EXCEPTION 'linked account % is in a room without its main account', NEW.user_id;
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER workspace_member_linked_account_has_main
  AFTER INSERT OR UPDATE OF linked_to_user_id ON sync.workspace_member
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION app.check_workspace_member_linked_account_has_main();
