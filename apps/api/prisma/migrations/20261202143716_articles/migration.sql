-- CreateTable
CREATE TABLE "articles" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "sku" VARCHAR(50) NOT NULL,
    "nom" VARCHAR(200) NOT NULL,
    "description" VARCHAR(1000),
    "categorie_id" UUID,
    "unite_base_id" UUID NOT NULL,
    "prix_vente" DECIMAL(12,2),
    "seuil_alerte" DECIMAL(14,3),
    "archive" BOOLEAN NOT NULL DEFAULT false,
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifie_le" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "codes_barres" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "codes_barres_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conversions_articles" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "article_id" UUID NOT NULL,
    "unite_id" UUID NOT NULL,
    "facteur" DECIMAL(14,4) NOT NULL,
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifie_le" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "conversions_articles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "articles_categorie_id_idx" ON "articles"("categorie_id");

-- CreateIndex
CREATE INDEX "articles_unite_base_id_idx" ON "articles"("unite_base_id");

-- CreateIndex
CREATE UNIQUE INDEX "articles_id_entreprise_id_key" ON "articles"("id", "entreprise_id");

-- CreateIndex
CREATE UNIQUE INDEX "articles_entreprise_id_sku_key" ON "articles"("entreprise_id", "sku");

-- CreateIndex
CREATE INDEX "codes_barres_article_id_idx" ON "codes_barres"("article_id");

-- CreateIndex
CREATE UNIQUE INDEX "codes_barres_entreprise_id_code_key" ON "codes_barres"("entreprise_id", "code");

-- CreateIndex
CREATE INDEX "conversions_articles_unite_id_idx" ON "conversions_articles"("unite_id");

-- CreateIndex
CREATE UNIQUE INDEX "conversions_articles_article_id_unite_id_key" ON "conversions_articles"("article_id", "unite_id");

-- CreateIndex
CREATE UNIQUE INDEX "unites_id_entreprise_id_key" ON "unites"("id", "entreprise_id");

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_categorie_id_entreprise_id_fkey" FOREIGN KEY ("categorie_id", "entreprise_id") REFERENCES "categories"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "articles" ADD CONSTRAINT "articles_unite_base_id_entreprise_id_fkey" FOREIGN KEY ("unite_base_id", "entreprise_id") REFERENCES "unites"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "codes_barres" ADD CONSTRAINT "codes_barres_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "codes_barres" ADD CONSTRAINT "codes_barres_article_id_entreprise_id_fkey" FOREIGN KEY ("article_id", "entreprise_id") REFERENCES "articles"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "conversions_articles" ADD CONSTRAINT "conversions_articles_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conversions_articles" ADD CONSTRAINT "conversions_articles_article_id_entreprise_id_fkey" FOREIGN KEY ("article_id", "entreprise_id") REFERENCES "articles"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "conversions_articles" ADD CONSTRAINT "conversions_articles_unite_id_entreprise_id_fkey" FOREIGN KEY ("unite_id", "entreprise_id") REFERENCES "unites"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ── Ajouté à la main ─────────────────────────────────────────────────────────

-- Contrôles dans la base (l'API les vérifie aussi, avec des messages clairs).
-- SKU : en majuscules ; lettres, chiffres, point, barre oblique, tiret ; commence par une lettre ou un chiffre.
ALTER TABLE articles ADD CONSTRAINT articles_sku_format
  CHECK (sku ~ '^[A-Z0-9][A-Z0-9./-]*$');
ALTER TABLE articles ADD CONSTRAINT articles_prix_vente_positif CHECK (prix_vente >= 0);
ALTER TABLE articles ADD CONSTRAINT articles_seuil_alerte_positif CHECK (seuil_alerte >= 0);
ALTER TABLE codes_barres ADD CONSTRAINT codes_barres_sans_espace CHECK (code ~ '^\S+$');
ALTER TABLE conversions_articles ADD CONSTRAINT conversions_articles_facteur_positif CHECK (facteur > 0);

-- L'unité de base est verrouillée dès la création : les quantités y sont comptées.
CREATE FUNCTION unite_base_verrouillee() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.unite_base_id <> OLD.unite_base_id THEN
    RAISE EXCEPTION 'L''unité de base d''un article ne change pas' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER articles_unite_base_verrouillee BEFORE UPDATE OF unite_base_id ON articles
  FOR EACH ROW EXECUTE FUNCTION unite_base_verrouillee();

-- Une unité secondaire n'est jamais l'unité de base de son article.
CREATE FUNCTION conversion_pas_unite_base() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM articles a WHERE a.id = NEW.article_id AND a.unite_base_id = NEW.unite_id) THEN
    RAISE EXCEPTION 'L''unité de base n''est pas une unité secondaire' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER conversions_articles_pas_unite_base BEFORE INSERT OR UPDATE ON conversions_articles
  FOR EACH ROW EXECUTE FUNCTION conversion_pas_unite_base();

-- Listes paginées triées par la base, dans l'ordre français, nombres compris (« Zone 2 » avant
-- « Zone 10 ») : ORDER BY nom COLLATE francais_naturel. Sans elle, « Zinc » passait avant « eau ».
CREATE COLLATION francais_naturel (provider = icu, locale = 'fr-CA-u-kn-true');
-- Recherche sans tenir compte des accents : unaccent(…) (« electricite » trouve « Électricité »).
CREATE EXTENSION IF NOT EXISTS unaccent;

-- Isolation entre entreprises, comme les autres tables (migration 20261126210000_isolation).
ALTER TABLE articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE articles FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON articles
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

ALTER TABLE codes_barres ENABLE ROW LEVEL SECURITY;
ALTER TABLE codes_barres FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON codes_barres
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

ALTER TABLE conversions_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversions_articles FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON conversions_articles
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

-- Droits. DELETE : un article jamais utilisé (avec ses codes-barres et unités secondaires), ou un
-- code-barres, une unité secondaire retirés d'un article. Dès qu'un mouvement fera référence à
-- l'article (étape 5, clé RESTRICT), la base refusera de le supprimer : on l'archive.
GRANT SELECT, INSERT, UPDATE, DELETE ON articles, codes_barres, conversions_articles TO relnis_app;
