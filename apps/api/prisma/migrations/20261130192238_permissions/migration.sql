-- CreateTable
CREATE TABLE "permissions" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "role" "role" NOT NULL,
    "action" VARCHAR(64) NOT NULL,
    "autorise" BOOLEAN NOT NULL,
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifie_le" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "permissions_entreprise_id_role_action_key" ON "permissions"("entreprise_id", "role", "action");

-- AddForeignKey
ALTER TABLE "permissions" ADD CONSTRAINT "permissions_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Ajouté à la main : isolation entre entreprises, comme entreprises et utilisateurs (migration 20261126210000_isolation).
ALTER TABLE permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE permissions FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON permissions
  USING (entreprise_id = entreprise_courante())
  WITH CHECK (entreprise_id = entreprise_courante());

-- Aucun DELETE (rien ne se supprime). relnis_systeme n'en a pas besoin : l'inscription ne crée aucun écart.
GRANT SELECT, INSERT, UPDATE ON permissions TO relnis_app;
