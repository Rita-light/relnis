/*
  Warnings:

  - A unique constraint covering the columns `[id,entreprise_id]` on the table `emplacements` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[id,entreprise_id]` on the table `motifs` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "type_mouvement" AS ENUM ('ENTREE', 'SORTIE', 'AJUSTEMENT', 'STOCK_INITIAL');

-- CreateEnum
CREATE TYPE "statut_mouvement" AS ENUM ('VALIDE');

-- CreateTable
CREATE TABLE "mouvements" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "numero" VARCHAR(20) NOT NULL,
    "type" "type_mouvement" NOT NULL,
    "statut" "statut_mouvement" NOT NULL DEFAULT 'VALIDE',
    "article_id" UUID NOT NULL,
    "emplacement_id" UUID NOT NULL,
    "quantite" DECIMAL(14,3) NOT NULL,
    "quantite_saisie" DECIMAL(14,3) NOT NULL,
    "unite_saisie_id" UUID NOT NULL,
    "facteur_saisie" DECIMAL(14,4) NOT NULL,
    "cout_unitaire" DECIMAL(18,6) NOT NULL,
    "valeur" DECIMAL(14,2) NOT NULL,
    "ecart_regularisation" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "motif_id" UUID,
    "commentaire" VARCHAR(500),
    "auteur_id" UUID NOT NULL,
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mouvements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "soldes" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "emplacement_id" UUID NOT NULL,
    "quantite" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "modifie_le" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "soldes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "couts_articles" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "cout_moyen" DECIMAL(18,6) NOT NULL,
    "dernier_cout" DECIMAL(18,6) NOT NULL,
    "modifie_le" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "couts_articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "couches_couts" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "mouvement_id" UUID NOT NULL,
    "quantite_initiale" DECIMAL(14,3) NOT NULL,
    "quantite_restante" DECIMAL(14,3) NOT NULL,
    "cout_unitaire" DECIMAL(18,6) NOT NULL,
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "couches_couts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consommations_couches" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "mouvement_id" UUID NOT NULL,
    "couche_id" UUID NOT NULL,
    "quantite" DECIMAL(14,3) NOT NULL,
    "cout_unitaire" DECIMAL(18,6) NOT NULL,
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consommations_couches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "compteurs" (
    "entreprise_id" UUID NOT NULL,
    "type" VARCHAR(10) NOT NULL,
    "annee" SMALLINT NOT NULL,
    "dernier_numero" INTEGER NOT NULL,

    CONSTRAINT "compteurs_pkey" PRIMARY KEY ("entreprise_id","type","annee")
);

-- CreateTable
CREATE TABLE "requetes_traitees" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "cle" UUID NOT NULL,
    "empreinte" CHAR(64) NOT NULL,
    "operation" VARCHAR(50) NOT NULL,
    "ressource_id" UUID NOT NULL,
    "utilisateur_id" UUID NOT NULL,
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "requetes_traitees_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "mouvements_article_id_cree_le_idx" ON "mouvements"("article_id", "cree_le");

-- CreateIndex
CREATE INDEX "mouvements_emplacement_id_idx" ON "mouvements"("emplacement_id");

-- CreateIndex
CREATE INDEX "mouvements_entreprise_id_cree_le_idx" ON "mouvements"("entreprise_id", "cree_le");

-- CreateIndex
CREATE UNIQUE INDEX "mouvements_id_entreprise_id_key" ON "mouvements"("id", "entreprise_id");

-- CreateIndex
CREATE UNIQUE INDEX "mouvements_entreprise_id_numero_key" ON "mouvements"("entreprise_id", "numero");

-- CreateIndex
CREATE INDEX "soldes_emplacement_id_idx" ON "soldes"("emplacement_id");

-- CreateIndex
CREATE UNIQUE INDEX "soldes_article_id_emplacement_id_key" ON "soldes"("article_id", "emplacement_id");

-- CreateIndex
CREATE UNIQUE INDEX "couts_articles_article_id_entreprise_id_key" ON "couts_articles"("article_id", "entreprise_id");

-- CreateIndex
CREATE INDEX "couches_couts_article_id_cree_le_idx" ON "couches_couts"("article_id", "cree_le");

-- CreateIndex
CREATE UNIQUE INDEX "couches_couts_id_entreprise_id_key" ON "couches_couts"("id", "entreprise_id");

-- CreateIndex
CREATE UNIQUE INDEX "couches_couts_mouvement_id_entreprise_id_key" ON "couches_couts"("mouvement_id", "entreprise_id");

-- CreateIndex
CREATE INDEX "consommations_couches_mouvement_id_idx" ON "consommations_couches"("mouvement_id");

-- CreateIndex
CREATE INDEX "consommations_couches_couche_id_idx" ON "consommations_couches"("couche_id");

-- CreateIndex
CREATE INDEX "requetes_traitees_entreprise_id_cree_le_idx" ON "requetes_traitees"("entreprise_id", "cree_le");

-- CreateIndex
CREATE UNIQUE INDEX "requetes_traitees_entreprise_id_cle_key" ON "requetes_traitees"("entreprise_id", "cle");

-- CreateIndex
CREATE UNIQUE INDEX "emplacements_id_entreprise_id_key" ON "emplacements"("id", "entreprise_id");

-- CreateIndex
CREATE UNIQUE INDEX "motifs_id_entreprise_id_key" ON "motifs"("id", "entreprise_id");

-- AddForeignKey
ALTER TABLE "mouvements" ADD CONSTRAINT "mouvements_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mouvements" ADD CONSTRAINT "mouvements_article_id_entreprise_id_fkey" FOREIGN KEY ("article_id", "entreprise_id") REFERENCES "articles"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "mouvements" ADD CONSTRAINT "mouvements_emplacement_id_entreprise_id_fkey" FOREIGN KEY ("emplacement_id", "entreprise_id") REFERENCES "emplacements"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "mouvements" ADD CONSTRAINT "mouvements_unite_saisie_id_entreprise_id_fkey" FOREIGN KEY ("unite_saisie_id", "entreprise_id") REFERENCES "unites"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "mouvements" ADD CONSTRAINT "mouvements_motif_id_entreprise_id_fkey" FOREIGN KEY ("motif_id", "entreprise_id") REFERENCES "motifs"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "mouvements" ADD CONSTRAINT "mouvements_auteur_id_entreprise_id_fkey" FOREIGN KEY ("auteur_id", "entreprise_id") REFERENCES "utilisateurs"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "soldes" ADD CONSTRAINT "soldes_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "soldes" ADD CONSTRAINT "soldes_article_id_entreprise_id_fkey" FOREIGN KEY ("article_id", "entreprise_id") REFERENCES "articles"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "soldes" ADD CONSTRAINT "soldes_emplacement_id_entreprise_id_fkey" FOREIGN KEY ("emplacement_id", "entreprise_id") REFERENCES "emplacements"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "couts_articles" ADD CONSTRAINT "couts_articles_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "couts_articles" ADD CONSTRAINT "couts_articles_article_id_entreprise_id_fkey" FOREIGN KEY ("article_id", "entreprise_id") REFERENCES "articles"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "couches_couts" ADD CONSTRAINT "couches_couts_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "couches_couts" ADD CONSTRAINT "couches_couts_article_id_entreprise_id_fkey" FOREIGN KEY ("article_id", "entreprise_id") REFERENCES "articles"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "couches_couts" ADD CONSTRAINT "couches_couts_mouvement_id_entreprise_id_fkey" FOREIGN KEY ("mouvement_id", "entreprise_id") REFERENCES "mouvements"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "consommations_couches" ADD CONSTRAINT "consommations_couches_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consommations_couches" ADD CONSTRAINT "consommations_couches_mouvement_id_entreprise_id_fkey" FOREIGN KEY ("mouvement_id", "entreprise_id") REFERENCES "mouvements"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "consommations_couches" ADD CONSTRAINT "consommations_couches_couche_id_entreprise_id_fkey" FOREIGN KEY ("couche_id", "entreprise_id") REFERENCES "couches_couts"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "compteurs" ADD CONSTRAINT "compteurs_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requetes_traitees" ADD CONSTRAINT "requetes_traitees_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "requetes_traitees" ADD CONSTRAINT "requetes_traitees_utilisateur_id_entreprise_id_fkey" FOREIGN KEY ("utilisateur_id", "entreprise_id") REFERENCES "utilisateurs"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ── Ajouté à la main ─────────────────────────────────────────────────────────

-- Contrôles dans la base (l'API les vérifie aussi, avec des messages clairs).
ALTER TABLE mouvements ADD CONSTRAINT mouvements_numero_format CHECK (numero ~ '^MVT-[0-9]{4}-[0-9]{6,}$');
ALTER TABLE mouvements ADD CONSTRAINT mouvements_quantite_non_nulle CHECK (quantite <> 0);
-- Le sens suit le type ; un ajustement va dans les deux sens.
ALTER TABLE mouvements ADD CONSTRAINT mouvements_sens CHECK (
  (type IN ('ENTREE', 'STOCK_INITIAL') AND quantite > 0)
  OR (type = 'SORTIE' AND quantite < 0)
  OR type = 'AJUSTEMENT'
);
ALTER TABLE mouvements ADD CONSTRAINT mouvements_saisie_positive CHECK (quantite_saisie > 0 AND facteur_saisie > 0);
ALTER TABLE mouvements ADD CONSTRAINT mouvements_cout_positif CHECK (cout_unitaire >= 0);
ALTER TABLE couts_articles ADD CONSTRAINT couts_articles_positifs CHECK (cout_moyen >= 0 AND dernier_cout >= 0);
-- Une couche reste entre 0 et sa quantité de départ (négative : des unités à combler).
ALTER TABLE couches_couts ADD CONSTRAINT couches_couts_bornes CHECK (
  (quantite_initiale > 0 AND quantite_restante BETWEEN 0 AND quantite_initiale)
  OR (quantite_initiale < 0 AND quantite_restante BETWEEN quantite_initiale AND 0)
);
ALTER TABLE couches_couts ADD CONSTRAINT couches_couts_cout_positif CHECK (cout_unitaire >= 0);
ALTER TABLE consommations_couches ADD CONSTRAINT consommations_couches_positives CHECK (quantite > 0 AND cout_unitaire >= 0);
ALTER TABLE compteurs ADD CONSTRAINT compteurs_valeurs CHECK (dernier_numero > 0 AND annee BETWEEN 2000 AND 9999);
ALTER TABLE requetes_traitees ADD CONSTRAINT requetes_traitees_empreinte CHECK (empreinte ~ '^[0-9a-f]{64}$');

-- Un mouvement ne se modifie ni ne se supprime, même par le propriétaire des tables (comme le journal).
CREATE FUNCTION refuser_modification_mouvement() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'mouvements : ajout seulement (% refusé)', TG_OP USING ERRCODE = 'insufficient_privilege';
END $$;
CREATE TRIGGER mouvements_ajout_seulement BEFORE UPDATE OR DELETE ON mouvements
  FOR EACH ROW EXECUTE FUNCTION refuser_modification_mouvement();
CREATE TRIGGER mouvements_pas_de_vidage BEFORE TRUNCATE ON mouvements
  FOR EACH STATEMENT EXECUTE FUNCTION refuser_modification_mouvement();

-- Méthode de coût et devise verrouillées dès le premier mouvement. Filet : l'API refuse d'abord (409).
CREATE FUNCTION valorisation_verrouillee() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.methode_valorisation IS DISTINCT FROM OLD.methode_valorisation OR NEW.devise IS DISTINCT FROM OLD.devise)
     AND EXISTS (SELECT 1 FROM mouvements WHERE entreprise_id = NEW.id) THEN
    RAISE EXCEPTION 'Méthode de coût et devise verrouillées : des mouvements existent' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER entreprises_valorisation_verrouillee BEFORE UPDATE OF methode_valorisation, devise ON entreprises
  FOR EACH ROW EXECUTE FUNCTION valorisation_verrouillee();

-- Isolation entre entreprises, comme les autres tables (migration 20261126210000_isolation).
ALTER TABLE mouvements ENABLE ROW LEVEL SECURITY;
ALTER TABLE mouvements FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON mouvements
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

ALTER TABLE soldes ENABLE ROW LEVEL SECURITY;
ALTER TABLE soldes FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON soldes
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

ALTER TABLE couts_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE couts_articles FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON couts_articles
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

ALTER TABLE couches_couts ENABLE ROW LEVEL SECURITY;
ALTER TABLE couches_couts FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON couches_couts
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

ALTER TABLE consommations_couches ENABLE ROW LEVEL SECURITY;
ALTER TABLE consommations_couches FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON consommations_couches
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

ALTER TABLE compteurs ENABLE ROW LEVEL SECURITY;
ALTER TABLE compteurs FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON compteurs
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

ALTER TABLE requetes_traitees ENABLE ROW LEVEL SECURITY;
ALTER TABLE requetes_traitees FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON requetes_traitees
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

-- Droits. Mouvements et consommations : lecture et ajout seulement (la vérité ne change pas).
-- Soldes, coûts, couches, compteurs : tenus à jour. Clés d'idempotence : effacées après 7 jours.
GRANT SELECT, INSERT ON mouvements, consommations_couches TO relnis_app;
GRANT SELECT, INSERT, UPDATE ON soldes, couts_articles, couches_couts, compteurs TO relnis_app;
GRANT SELECT, INSERT, DELETE ON requetes_traitees TO relnis_app;
