-- CreateEnum
CREATE TYPE "methode_valorisation" AS ENUM ('COUT_MOYEN', 'PEPS');

-- CreateEnum
CREATE TYPE "type_emplacement" AS ENUM ('ENTREPOT', 'MAGASIN', 'VEHICULE', 'CHANTIER');

-- CreateEnum
CREATE TYPE "type_motif" AS ENUM ('ENTREE', 'SORTIE', 'AJUSTEMENT');

-- AlterTable
ALTER TABLE "entreprises" ADD COLUMN     "adresse" VARCHAR(300),
ADD COLUMN     "fin_exercice_jour" SMALLINT NOT NULL DEFAULT 31,
ADD COLUMN     "fin_exercice_mois" SMALLINT NOT NULL DEFAULT 12,
ADD COLUMN     "methode_valorisation" "methode_valorisation" NOT NULL DEFAULT 'COUT_MOYEN',
ADD COLUMN     "region" VARCHAR(2) NOT NULL DEFAULT 'QC',
ADD COLUMN     "seuil_approbation" DECIMAL(12,2) NOT NULL DEFAULT 100,
ADD COLUMN     "stock_negatif_autorise" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "emplacements" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "nom" VARCHAR(100) NOT NULL,
    "type" "type_emplacement" NOT NULL DEFAULT 'ENTREPOT',
    "adresse" VARCHAR(300),
    "archive" BOOLEAN NOT NULL DEFAULT false,
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifie_le" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "emplacements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "nom" VARCHAR(100) NOT NULL,
    "categorie_parent_id" UUID,
    "archive" BOOLEAN NOT NULL DEFAULT false,
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifie_le" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unites" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "nom" VARCHAR(50) NOT NULL,
    "symbole" VARCHAR(10) NOT NULL,
    "archive" BOOLEAN NOT NULL DEFAULT false,
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifie_le" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "unites_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "motifs" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "nom" VARCHAR(100) NOT NULL,
    "type" "type_motif" NOT NULL,
    "archive" BOOLEAN NOT NULL DEFAULT false,
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifie_le" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "motifs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "emplacements_entreprise_id_nom_key" ON "emplacements"("entreprise_id", "nom");

-- CreateIndex
CREATE INDEX "categories_categorie_parent_id_idx" ON "categories"("categorie_parent_id");

-- CreateIndex
CREATE UNIQUE INDEX "categories_id_entreprise_id_key" ON "categories"("id", "entreprise_id");

-- CreateIndex
CREATE UNIQUE INDEX "categories_entreprise_id_categorie_parent_id_nom_key" ON "categories"("entreprise_id", "categorie_parent_id", "nom");

-- CreateIndex
CREATE UNIQUE INDEX "unites_entreprise_id_nom_key" ON "unites"("entreprise_id", "nom");

-- CreateIndex
CREATE UNIQUE INDEX "motifs_entreprise_id_type_nom_key" ON "motifs"("entreprise_id", "type", "nom");

-- AddForeignKey
ALTER TABLE "emplacements" ADD CONSTRAINT "emplacements_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_categorie_parent_id_entreprise_id_fkey" FOREIGN KEY ("categorie_parent_id", "entreprise_id") REFERENCES "categories"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "unites" ADD CONSTRAINT "unites_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "motifs" ADD CONSTRAINT "motifs_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ── Ajouté à la main ─────────────────────────────────────────────────────────

-- Contrôles dans la base (l'API les vérifie aussi, avec des messages clairs).
ALTER TABLE entreprises ADD CONSTRAINT entreprises_fin_exercice_valide
  CHECK (fin_exercice_mois BETWEEN 1 AND 12 AND fin_exercice_jour BETWEEN 1 AND 31);
ALTER TABLE entreprises ADD CONSTRAINT entreprises_seuil_approbation_positif
  CHECK (seuil_approbation >= 0);

-- Données de départ des entreprises déjà inscrites (les nouvelles les reçoivent à l'inscription :
-- src/referentiels/donnees-depart.ts). Des exemples, que l'entreprise renomme ou retire à son gré.
INSERT INTO emplacements (id, entreprise_id, nom, type, modifie_le)
SELECT uuidv7(), e.id, 'Entrepôt principal', 'ENTREPOT', now() FROM entreprises e;

INSERT INTO unites (id, entreprise_id, nom, symbole, modifie_le)
SELECT uuidv7(), e.id, u.nom, u.symbole, now()
FROM entreprises e
CROSS JOIN (VALUES
  ('Pièce', 'pc'), ('Boîte', 'bte'), ('Paquet', 'pqt'), ('Rouleau', 'rl'),
  ('Mètre', 'm'), ('Pied', 'pi'), ('Kilogramme', 'kg'), ('Litre', 'L')
) AS u (nom, symbole);

INSERT INTO motifs (id, entreprise_id, nom, type, modifie_le)
SELECT uuidv7(), e.id, m.nom, m.type::type_motif, now()
FROM entreprises e
CROSS JOIN (VALUES
  ('Achat', 'ENTREE'), ('Retour d''un client', 'ENTREE'),
  ('Vente', 'SORTIE'), ('Usage interne', 'SORTIE'), ('Perte', 'SORTIE'),
  ('Casse', 'AJUSTEMENT'), ('Perte', 'AJUSTEMENT'), ('Vol', 'AJUSTEMENT'), ('Erreur de comptage', 'AJUSTEMENT')
) AS m (nom, type);

-- Isolation entre entreprises, comme les autres tables (migration 20261126210000_isolation).
ALTER TABLE emplacements ENABLE ROW LEVEL SECURITY;
ALTER TABLE emplacements FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON emplacements
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON categories
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

ALTER TABLE unites ENABLE ROW LEVEL SECURITY;
ALTER TABLE unites FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON unites
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

ALTER TABLE motifs ENABLE ROW LEVEL SECURITY;
ALTER TABLE motifs FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON motifs
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

-- Droits. relnis_systeme ajoute seulement : les données de départ, à l'inscription.
GRANT INSERT ON emplacements, categories, unites, motifs TO relnis_systeme;
GRANT SELECT, INSERT, UPDATE ON emplacements, categories, unites, motifs TO relnis_app;
-- Seule exception à « rien ne se supprime » : une ligne de ces listes qui n'a jamais servi (exemple, faute
-- de frappe). Dès qu'un article, un mouvement ou un stock y fait référence (clé étrangère RESTRICT), la base
-- refuse la suppression : on archive. Chaque suppression est inscrite au journal, avec les valeurs d'avant.
GRANT DELETE ON emplacements, categories, unites, motifs TO relnis_app;
