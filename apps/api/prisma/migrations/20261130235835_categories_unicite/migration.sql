-- Nom unique sous un même parent, y compris pour les catégories principales (parent vide).
-- Sans NULLS NOT DISTINCT, deux parents vides comptent comme différents : deux « Plomberie »
-- principales passaient. Même index, même nom (celui du schéma Prisma), avec cette seule option.
DROP INDEX "categories_entreprise_id_categorie_parent_id_nom_key";
CREATE UNIQUE INDEX "categories_entreprise_id_categorie_parent_id_nom_key"
  ON "categories" ("entreprise_id", "categorie_parent_id", "nom") NULLS NOT DISTINCT;

-- Une catégorie n'est jamais sa propre parente (la limite de 2 niveaux est vérifiée par l'API).
ALTER TABLE categories ADD CONSTRAINT categories_pas_sa_propre_parente
  CHECK (categorie_parent_id IS NULL OR categorie_parent_id <> id);
