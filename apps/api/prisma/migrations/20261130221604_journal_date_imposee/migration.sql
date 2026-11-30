-- La date d'une ligne du journal est celle de la base, jamais celle envoyée par l'API : pas d'antidatage.
-- now() : début de la transaction, donc la même date que l'action journalisée.
CREATE FUNCTION imposer_date_journal() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  NEW.cree_le := now();
  RETURN NEW;
END $$;

CREATE TRIGGER journal_audit_date_imposee
  BEFORE INSERT ON journal_audit
  FOR EACH ROW EXECUTE FUNCTION imposer_date_journal();
