-- CreateTable
CREATE TABLE "journal_audit" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "utilisateur_id" UUID,
    "role" "role",
    "action" VARCHAR(64) NOT NULL,
    "table_concernee" VARCHAR(64),
    "ligne_id" UUID,
    "valeur_avant" JSONB,
    "valeur_apres" JSONB,
    "adresse_ip" VARCHAR(45),
    "appareil" VARCHAR(255),
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "journal_audit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "journal_audit_entreprise_id_cree_le_idx" ON "journal_audit"("entreprise_id", "cree_le" DESC);

-- CreateIndex
CREATE INDEX "journal_audit_utilisateur_id_idx" ON "journal_audit"("utilisateur_id");

-- AddForeignKey
ALTER TABLE "journal_audit" ADD CONSTRAINT "journal_audit_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_audit" ADD CONSTRAINT "journal_audit_utilisateur_id_fkey" FOREIGN KEY ("utilisateur_id") REFERENCES "utilisateurs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Ajouté à la main : isolation entre entreprises, comme les autres tables (migration 20261126210000_isolation).
ALTER TABLE journal_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE journal_audit FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON journal_audit
  USING (entreprise_id = entreprise_courante())
  WITH CHECK (entreprise_id = entreprise_courante());

-- Ajout seulement, première barrière : aucun rôle de l'API n'a UPDATE ni DELETE.
-- relnis_systeme ajoute (événements de l'authentification) sans pouvoir relire le journal.
GRANT SELECT, INSERT ON journal_audit TO relnis_app;
GRANT INSERT ON journal_audit TO relnis_systeme;

-- Deuxième barrière : la base refuse toute modification, suppression ou vidage, même au propriétaire des tables.
CREATE FUNCTION refuser_modification_journal() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  RAISE EXCEPTION 'journal_audit : ajout seulement (% refusé)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER journal_audit_ajout_seulement
  BEFORE UPDATE OR DELETE ON journal_audit
  FOR EACH ROW EXECUTE FUNCTION refuser_modification_journal();

CREATE TRIGGER journal_audit_pas_de_vidage
  BEFORE TRUNCATE ON journal_audit
  FOR EACH STATEMENT EXECUTE FUNCTION refuser_modification_journal();
